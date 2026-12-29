import * as THREE from 'three/webgpu';
import type { PartInstance, SimEvent, SimWorld } from '../../sim/index.ts';
import { TABLE } from '../../sim/constants.ts';
import { BALLOON, balloonY } from '../../sim/parts/ballon.ts';
import { Rope, SoftRope } from '../rope.ts';
import { FireView, poseOf } from './_feuer.ts';

const THREAD = 0.0011;
const COLOR = '#C8372D';
/** Height of the balloon's centre in the model file. */
const MODEL_Y = 0.335;
/** Top wire of the ring on the weight, and the waist between knot and lip (below the balloon's centre). */
const RING = 0.0226;
const WAIST = -0.1147;

/** Toy balloon on a thread: wobbles, trails its thread, bursts into rags. */
export class BallonView extends FireView {
  /** Thread that stays with the weight, and thread that stays with the balloon. */
  private low?: Rope;
  private high?: Rope;
  private lowSoft: SoftRope | null = null;
  private highSoft: SoftRope | null = null;
  private long = 0;
  private wobble = 0;
  private wobbleAge = 0;
  private burnt = false;
  private pose = new THREE.Matrix4();

  override async load(part: PartInstance): Promise<void> {
    await super.load(part);
    const faden = this.params['faden'];
    this.long = typeof faden === 'number' ? faden : 0;
    const offset = this.offsets.get('ballon');
    if (offset) offset.premultiply(_m.makeTranslation(0, balloonY(faden) - MODEL_Y, 0));
    const weight = this.node('gewicht');
    if (weight) weight.visible = this.long > 0;
    if (this.long > 0) {
      const make = (): Rope => {
        const r = new Rope({ style: 'zwirn', radius: THREAD, length: this.long + 0.09, smooth: true });
        this.ctx.scene.add(r.mesh);
        return r;
      };
      this.low = make();
      this.high = make();
      this.high.mesh.visible = false;
    }
  }

  protected override reset(): void {
    this.lowSoft = this.highSoft = null;
    this.burnt = false;
    this.wobble = 0;
    for (const r of [this.low, this.high]) if (r) r.char = [0, 0];
  }

  protected show(part: PartInstance, alpha: number, dt: number): void {
    const body = part.bodies.get('ballon');
    const node = this.nodes.get('ballon');
    const st = part.state;
    if (body?.alive && node) {
      this.pose.copy(poseOf(body, alpha));
      this.wobbleAge += dt;
      const a = this.wobble * Math.exp(-this.wobbleAge * 5) * Math.sin(this.wobbleAge * 42);
      if (Math.abs(a) > 1e-4) node.matrix.copy(this.pose).multiply(_m.makeScale(1 + a * 0.5, 1 - a, 1 + a * 0.5)).multiply(this.offsets.get('ballon')!);
    }
    const { low, high } = this;
    if (!low || !high) return;
    const free = st['frei'] === true;
    const popped = st['popped'] === true;
    if (!free && !popped) {
      low.mesh.visible = true;
      high.mesh.visible = false;
      low.set([...this.ringLoop(), ...this.waistLoop()]);
      return;
    }
    // it has just been cut, or the balloon has just gone
    if (!this.lowSoft && !this.highSoft) {
      const share = free ? (st['schnitt'] as number) : 1;
      const from = this.toWorld(0, RING + THREAD, 0);
      const to = new THREE.Vector3(0, WAIST, 0).applyMatrix4(this.pose);
      const cut = from.clone().lerp(to, share);
      const [a, b] = [share * this.long, (1 - share) * this.long];
      if (a > 0.012) this.lowSoft = new SoftRope([...from.toArray(), ...cut.toArray()], { floor: part.pos.y + THREAD, drag: 2.5, stiffness: 0.1 }, count(a));
      if (b > 0.012) this.highSoft = new SoftRope([...to.toArray(), ...cut.toArray()], { floor: floorAt(to), drag: 2.5, stiffness: 0.1 }, count(b));
      this.lowSoft?.push(0.10, 0, 0.16, (i) => i / this.lowSoft!.count);
      this.highSoft?.push(-0.12, 0, 0.10, (i) => i / this.highSoft!.count);
      const c = this.burnt ? 0.009 : 0;
      low.char = [0, c];
      high.char = [0, c];
    }
    low.mesh.visible = true;
    high.mesh.visible = this.highSoft !== null;
    const { lowSoft, highSoft } = this;
    const loop = this.ringLoop();
    if (lowSoft) {
      const n = loop.length;
      lowSoft.pin(0, loop[n - 3]!, loop[n - 2]!, loop[n - 1]!);
      lowSoft.step(dt);
      low.set([...loop, ...lowSoft.points.subarray(3)]);
    } else low.set(loop);
    if (highSoft) {
      if (popped) {
        highSoft.free(0);
        highSoft.step(dt);
        high.set(highSoft.points);
      } else {
        const w = this.waistLoop().reverse3();
        const n = w.length;
        highSoft.pin(0, w[n - 3]!, w[n - 2]!, w[n - 1]!);
        highSoft.step(dt);
        high.set([...w, ...highSoft.points.subarray(3)]);
      }
    }
  }

  /** Two turns around the wire of the ring, ending above it (world). */
  private ringLoop(): number[] {
    const out: number[] = [];
    for (let i = 0; i <= 18; i++) {
      const a = (i / 18) * 2.25 * 2 * Math.PI - Math.PI * 0.5;
      const r = 0.0021;
      this.toWorld((i / 18 - 0.5) * 0.0036, RING + Math.sin(a) * r, Math.cos(a) * r, _v);
      out.push(_v.x, _v.y, _v.z);
    }
    this.toWorld(0.0006, RING + 0.007, 0, _v);
    out.push(_v.x, _v.y, _v.z);
    return out;
  }

  /** From the thread up into two and a half turns around the balloon's waist (world). */
  private waistLoop(): Points {
    const out = new Points();
    _v.set(0, WAIST - 0.013, 0.0026).applyMatrix4(this.pose);
    out.push(_v.x, _v.y, _v.z);
    for (let i = 0; i <= 26; i++) {
      const a = (i / 26) * 2.5 * 2 * Math.PI;
      const r = 0.0046 + THREAD;
      _v.set(Math.sin(a) * r, WAIST - 0.0012 + (i / 26) * 0.0030, Math.cos(a) * r).applyMatrix4(this.pose);
      out.push(_v.x, _v.y, _v.z);
    }
    return out;
  }

  override onEvent(e: SimEvent): void {
    if (!this.fx) return;
    if (e.type === 'pop') this.fx.pop(e.pos, BALLOON.r, COLOR);
    else if (e.type === 'cut') {
      this.burnt = e.data?.['verbrannt'] === true;
      if (this.burnt) this.fx.wisp(e.pos, { count: 8, seconds: 0.5, size: 0.035, opacity: 0.3 });
      this.wobble = 0.05;
      this.wobbleAge = 0;
    } else if (e.type === 'impact') {
      this.wobble = Math.min(0.09, 0.02 + e.strength * 0.1);
      this.wobbleAge = 0;
    }
  }

  override objects(): THREE.Object3D[] {
    return [...super.objects(), ...[this.low, this.high].flatMap((r) => (r ? [r.mesh] : []))];
  }

  override dispose(): void {
    this.low?.mesh.removeFromParent();
    this.high?.mesh.removeFromParent();
    this.low?.dispose();
    this.high?.dispose();
    super.dispose();
  }
}

class Points extends Array<number> {
  /** The same points from last to first. */
  reverse3(): number[] {
    const out: number[] = [];
    for (let i = this.length - 3; i >= 0; i -= 3) out.push(this[i]!, this[i + 1]!, this[i + 2]!);
    return out;
  }
}

const count = (length: number): number => Math.max(5, Math.min(32, Math.round(length / 0.013)));
const floorAt = (p: THREE.Vector3): number => (Math.abs(p.x) < TABLE.hx && Math.abs(p.z) < TABLE.hz ? 0 : -0.9) + THREAD;
const _m = new THREE.Matrix4();
const _v = new THREE.Vector3();
