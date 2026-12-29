import * as THREE from 'three/webgpu';
import type { PartInstance, SimEvent, SimWorld } from '../../sim/index.ts';
import type { EffectLight } from '../engine-lights.ts';
import { Rope, SoftRope } from '../rope.ts';
import type { RopeOptions } from '../rope.ts';
import { vfx } from '../vfx/index.ts';
import type { Flame, Vfx } from '../vfx/index.ts';
import { PartView, poseMatrix } from '../view.ts';

/** Shared by the views of the chain mechanics (family B). */

/** Something that is knocked and rings out: angle or offset of a damped spring, independent of the frame rate. */
export class Wobble {
  x = 0;
  v = 0;
  /** freq in Hz, damp = share of the amplitude lost per second (exponent). */
  constructor(private freq: number, private damp: number) {}
  kick(v: number): void {
    this.v += v;
  }
  reset(): void {
    this.x = this.v = 0;
  }
  get quiet(): boolean {
    return Math.abs(this.x) < 1e-6 && Math.abs(this.v) < 1e-5;
  }
  /** Exact solution of the damped oscillator over dt. */
  step(dt: number): number {
    if (dt <= 0 || this.quiet) return this.x;
    const w = 2 * Math.PI * this.freq;
    const e = Math.exp(-this.damp * dt);
    const c = Math.cos(w * dt);
    const s = Math.sin(w * dt);
    const b = (this.v + this.damp * this.x) / w;
    const x = e * (this.x * c + b * s);
    this.v = e * (w * (b * c - this.x * s)) - this.damp * x;
    this.x = x;
    if (this.quiet) this.reset();
    return this.x;
  }
}

/** Points of an arc from angle a to b (radians, in the xy plane) around (x, y). */
export function arc(x: number, y: number, r: number, a: number, b: number, z = 0, n = 10): number[] {
  const out: number[] = [];
  for (let i = 0; i <= n; i++) {
    const t = a + ((b - a) * i) / n;
    out.push(x + r * Math.cos(t), y + r * Math.sin(t), z);
  }
  return out;
}

/** The same polyline from its other end. */
export function reversed(p: ArrayLike<number>): number[] {
  const out: number[] = [];
  for (let i = p.length - 3; i >= 0; i -= 3) out.push(p[i]!, p[i + 1]!, p[i + 2]!);
  return out;
}

/** Subclasses fill in `build`, `animate` and `event`; the engine already asks for frames while the model is loading. */
export abstract class MechanikView extends PartView {
  protected fx!: Vfx;
  private ready = false;
  private inverse = new THREE.Matrix4();

  /** Once, after the model has been loaded. */
  protected abstract build(part: PartInstance): void;
  /** Every frame, after the nodes of the sim bodies have been placed. */
  protected abstract animate(part: PartInstance, alpha: number, dt: number, world: SimWorld): void;
  protected event(_e: SimEvent, _part: PartInstance): void {}

  override async load(part: PartInstance): Promise<void> {
    await super.load(part);
    this.fx = vfx(this.ctx);
    this.build(part);
    this.ready = true;
  }

  override update(part: PartInstance, alpha: number, dt: number, world: SimWorld): void {
    super.update(part, alpha, dt, world);
    if (!this.ready) return;
    this.fx.enter(world); // clears what the last run or level left behind
    this.fx.tick(dt);
    this.animate(part, alpha, dt, world);
  }

  override onEvent(e: SimEvent, part: PartInstance): void {
    if (this.ready) this.event(e, part);
  }

  override objects(): THREE.Object3D[] {
    return this.ready ? [...super.objects(), this.fx.root] : super.objects();
  }

  protected find(name: string): THREE.Object3D | undefined {
    for (const root of [this.group, ...this.nodes.values()]) {
      const o = root.name === name ? root : root.getObjectByName(name);
      if (o) return o;
    }
    return undefined;
  }

  /**
   * Joint for a node that no sim body drives: turn or shift the returned group, its axes are those of the part. The pivot
   * comes from the extras of the GLB, because quantization moves the origins of the nodes. Dummy if there is no model.
   */
  protected joint(name: string): THREE.Group {
    const g = new THREE.Group();
    const node = this.find(name);
    const at = node?.userData['pivot'] as number[] | undefined;
    if (!node?.parent || !at) return g;
    g.name = `${name}_gelenk`;
    node.parent.add(g);
    this.group.updateMatrixWorld(true);
    const m = this.group.matrixWorld.clone().multiply(new THREE.Matrix4().makeTranslation(at[0]!, at[1]!, at[2]!));
    m.premultiply(node.parent.matrixWorld.clone().invert()).decompose(g.position, g.quaternion, g.scale);
    g.updateMatrixWorld(true);
    g.attach(node);
    return g;
  }

  /** Point fixed to a sim body, in part space, between the last two ticks. */
  protected onBody(part: PartInstance, body: string, alpha: number, x: number, y: number, z: number): THREE.Vector3 {
    return this.local(_w.set(x, y, z).applyMatrix4(poseMatrix(part.bodies.get(body)!, alpha)));
  }

  /** World point → part-local point. */
  protected local(p: { x: number; y: number; z: number }): THREE.Vector3 {
    this.group.updateMatrixWorld();
    return new THREE.Vector3(p.x, p.y, p.z).applyMatrix4(this.inverse.copy(this.group.matrixWorld).invert());
  }

}

const _w = new THREE.Vector3();
export const X = new THREE.Vector3(1, 0, 0);
export const Y = new THREE.Vector3(0, 1, 0);
export const Z = new THREE.Vector3(0, 0, 1);

/**
 * A rope that can be cut or burnt: `main` stays tied to the moving thing, `stub` stays at the eyelet. Handles flame, soot,
 * frayed ends and the soft fall of the stub; the subclass supplies the shape of `main`.
 */
export abstract class SeilView extends MechanikView {
  protected main!: Rope;
  protected stub!: Rope;
  protected fallen: SoftRope | null = null;
  /** Height above the eyelet where the rope parted, and how. */
  protected parted: { at: THREE.Vector3; how: string } | null = null;
  /** Seconds since then. */
  protected since = 0;
  private flame: Flame | null = null;
  private light: EffectLight | null = null;
  private burnAt = new THREE.Vector3();
  private heat = 0;
  private glow = 0;

  protected ropes(main: RopeOptions, stub: number): void {
    this.main = new Rope(main);
    this.stub = new Rope({ ...main, length: stub, smooth: true });
    this.stub.mesh.visible = false;
    this.group.add(this.main.mesh, this.stub.mesh);
    this.flame = this.fx.flame({ height: 0.03, width: 0.42, rough: 0.7 });
    if (!this.ctx.preview) this.light = this.ctx.lights.acquire({ color: 0xffa04a, intensity: 0, range: 0.7, flicker: 1.4 });
  }

  /** Points of the stub right after the cut, starting at the eyelet; empty if nothing stays there. */
  protected abstract stubPoints(at: THREE.Vector3): number[];
  /** Lays `main`; called every frame after a cut has been dealt with. */
  protected abstract shape(part: PartInstance, alpha: number, dt: number): void;
  /** World position of the loose end of the main rope, after `shape`. */
  protected abstract looseEnd(): THREE.Vector3;

  protected override event(e: SimEvent): void {
    if (e.type === 'ignite') this.burnAt.copy(this.local(e.pos));
    if (e.type === 'cut') this.parted = { at: this.local(e.pos), how: String(e.data?.['wie'] ?? 'schnitt') };
  }

  protected override animate(part: PartInstance, alpha: number, dt: number, _world: SimWorld): void {
    const st = part.state;
    const cut = st['cut'] === true;
    if (!cut && (this.parted || this.fallen || this.since)) this.mend();
    if (cut) this.since += dt;
    if (cut && this.parted && !this.fallen) {
      const fire = this.parted.how === 'feuer';
      const p = this.stubPoints(this.parted.at);
      this.fallen = new SoftRope(p, { floor: this.radius, stiffness: 0.35, drag: 1.5 }, 14);
      this.fallen.push(0.35, 0.1, 0.22, (i) => (i / 13) ** 2);
      this.stub.mesh.visible = true;
      this.main.fray = [0, fire ? 0.75 : 0.5];
      this.stub.fray = [0, fire ? 0.6 : 0.45];
      this.main.char = [0, fire ? 0.035 : 0];
      this.stub.char = [0, fire ? 0.025 : 0];
    }
    if (this.fallen) {
      this.fallen.step(dt);
      this.stub.set(this.stubShape(this.fallen.points));
    }
    this.shape(part, alpha, dt);
    this.burn(st['brennt'] === true, cut && this.parted?.how === 'feuer', dt);
  }

  /** Hook for the knot in front of the falling points. */
  protected stubShape(points: Float32Array): ArrayLike<number> {
    return points;
  }

  protected abstract radius: number;

  private burn(on: boolean, after: boolean, dt: number): void {
    if (this.ctx.preview || !this.flame) return;
    // The upper end goes on burning for a moment, then it only smokes.
    const wanted = on ? 1 : after && this.since < 0.5 ? 0.6 : 0;
    const before = this.heat;
    this.heat += (wanted - this.heat) * Math.min(1, dt * (wanted > this.heat ? 7 : 5));
    if (dt === 0 && !on && !after) this.heat = 0;
    const at = on || !after ? this.group.localToWorld(_v.copy(this.burnAt)) : this.looseEnd();
    this.flame.position.copy(at);
    this.flame.strength = this.heat;
    if (this.light) {
      this.light.position.set(at.x, at.y + 0.02, at.z);
      this.light.intensity = 0.06 * this.heat;
    }
    if (on) this.main.char = [0, 0];
    if (after && before >= 0.25 && this.heat < 0.25 && this.glow === 0) {
      this.glow = 1;
      this.fx.wisp(at, { count: 9, size: 0.04, seconds: 1.1, opacity: 0.3 });
    }
  }

  /** Back to the start. */
  protected mend(): void {
    this.parted = this.fallen = null;
    this.since = this.heat = this.glow = 0;
    this.stub.mesh.visible = false;
    this.main.fray = [0, 0];
    this.main.char = [0, 0];
  }

  override dispose(): void {
    this.flame?.release();
    this.light?.release();
    this.main?.dispose();
    this.stub?.dispose();
    super.dispose();
  }
}
const _v = new THREE.Vector3();
