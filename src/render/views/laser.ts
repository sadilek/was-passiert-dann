import * as THREE from 'three/webgpu';
import type { PartInstance, SimWorld } from '../../sim/index.ts';
import { effectMaterial, effectSprite, makeGlow, markEffect, ORDER } from '../engine-materials.ts';
import type { Glow } from '../engine-materials.ts';
import type { EffectLight } from '../engine-lights.ts';
import { T } from '../engine-tsl.ts';
import type { Uniform } from '../view.ts';
import { ease, StromView } from './strom.ts';

/** Radius of the visible haze around the beam; the core is a tenth of it. */
const HAZE = 0.011;
const MAX = 13;
const X = new THREE.Vector3(1, 0, 0);
const UP = new THREE.Vector3(0, 1, 0);

/** The beam itself; `power` 0…1. Shared with the preview of the turning mirror, so that both are one shader. */
export function beamMaterial(time: Uniform<number>, power: Uniform<number>): THREE.MeshBasicNodeMaterial {
  // Distance of the line of sight from the axis: 0 in the middle, 1 at the silhouette of the cylinder.
  // Measured at right angles to the beam, or the core would vanish when it runs towards the camera.
  const axis = T.modelViewMatrix.mul(T.vec4(1, 0, 0, 0)).xyz.normalize();
  const eye = T.positionViewDirection;
  const facing = T.normalView.normalize().dot(eye.sub(axis.mul(eye.dot(axis))).normalize()).abs().clamp(0, 1);
  const d = facing.mul(facing).oneMinus().sqrt();
  const w = T.positionWorld;
  const smoke = T.mx_fractal_noise_float(w.mul(T.vec3(9, 14, 9)).add(T.vec3(0, time.mul(-0.05), time.mul(0.03))), 3).mul(0.55).add(0.75).clamp(0.2, 1.5);
  // Single motes flash up as they drift through.
  const cell = w.mul(210).add(T.vec3(time.mul(1.7), time.mul(-2.3), time.mul(1.1)));
  const mote = T.mx_noise_float(cell).smoothstep(0.52, 0.8);
  const core = d.smoothstep(0.17, 0.05);
  const haze = d.oneMinus().pow(3);
  const color = T.vec3(1, 0.045, 0.02).mul(core.mul(smoke.mul(0.45).add(0.55)).mul(9.5)).add(T.vec3(1, 0.03, 0.012).mul(haze.mul(smoke).mul(1.25)))
    .add(T.vec3(1, 0.16, 0.09).mul(haze.mul(mote).mul(9)));
  return effectMaterial({ color, opacity: power, soft: 0 });
}

/** One metre of it from the origin along +X, or a piece of the given length. */
export const beamGeometry = (length = 1, from = 0): THREE.CylinderGeometry =>
  new THREE.CylinderGeometry(HAZE, HAZE, length, 20, 1, true).rotateZ(-Math.PI / 2).translate(from + length / 2, 0, 0);

/**
 * Beam from mirror to mirror with dust in it, a glowing point where it ends and a spot of light around that. While
 * building, the sim is asked for the path of a run that has not begun, so the player sees at once where the beam goes.
 */
export class LaserView extends StromView {
  private root = new THREE.Group();
  private beams: THREE.Mesh[] = [];
  private spots: THREE.Sprite[] = [];
  private rod: Glow[] = [];
  private light: EffectLight | null = null;
  private power = T.uniform(0);

  override async load(part: PartInstance): Promise<void> {
    await super.load(part);
    this.rod = this.meshes('linse').map((m) => {
      const g = makeGlow(m, 0xff1408);
      this.own(m);
      return g;
    });
    if (this.ctx.preview) return;
    this.light = this.ctx.lights.acquire({ color: 0xff1a08, intensity: 0, range: 0.45 });
    this.build();
    this.root.name = 'Strahl';
    this.ctx.scene.add(this.root);
  }

  private build(): void {
    const { time } = this.ctx;
    const m = beamMaterial(time, this.power);
    this.owned.push(m);
    const g = beamGeometry();
    // End point: small white-hot centre, soft halo, faint cross that shimmers.
    const p = T.uv().sub(0.5).mul(2);
    const r = p.length();
    const shimmer = T.mx_noise_float(T.vec3(p.mul(7), time.mul(5))).mul(0.5).add(0.75);
    const halo = r.oneMinus().clamp(0, 1).pow(3);
    const hot = r.smoothstep(0.16, 0.02);
    const spot = effectSprite({
      color: T.vec3(1, 0.05, 0.02).mul(halo.mul(shimmer).mul(2.6)).add(T.vec3(1, 0.22, 0.12).mul(hot.mul(26))), opacity: this.power, scale: T.float(0.06), soft: 0,
    });
    this.owned.push(spot);
    for (let i = 0; i < MAX; i++) {
      const beam = new THREE.Mesh(g, m);
      beam.renderOrder = ORDER.fire;
      const s = new THREE.Sprite(spot);
      s.renderOrder = ORDER.sparks;
      this.beams.push(beam);
      this.spots.push(s);
      this.root.add(markEffect(beam), markEffect(s));
    }
    for (const o of this.root.children) o.visible = false;
  }

  override update(part: PartInstance, alpha: number, dt: number, world: SimWorld): void {
    super.update(part, alpha, dt, world);
    world.aimLasers();
    const on = part.state['on'] === true;
    const level = ease(this.power.value as number, on ? 1 : 0, dt, on ? 30 : 45);
    this.power.value = level;
    for (const g of this.rod) g.strength = 0.03 + 9 * level;
    const path = world.lasers.find((l) => l.part.id === part.id)?.path ?? [];
    if (!this.beams.length) return;
    const n = on ? path.length - 1 : 0;
    for (let i = 0; i < MAX; i++) {
      const [beam, spot] = [this.beams[i]!, this.spots[i]!];
      beam.visible = spot.visible = i < n;
      if (i >= n) continue;
      const a = _a.copy(path[i] as THREE.Vector3);
      const b = _b.copy(path[i + 1] as THREE.Vector3);
      const l = a.distanceTo(b);
      _d.subVectors(b, a).divideScalar(l || 1);
      beam.position.copy(a);
      beam.quaternion.setFromUnitVectors(X, _d);
      beam.scale.set(l, 1, 1);
      // A beam that leaves the table ends in the air: no spot there. Mirrors only show a faint one.
      const last = i === n - 1;
      spot.visible = !last || l < 5.9;
      spot.position.copy(b).addScaledVector(_d, -0.002);
      spot.scale.setScalar(last ? 1 : 0.4);
    }
    if (!this.light) return;
    this.light.intensity = n > 0 && this.spots[n - 1]!.visible ? 0.05 * level : 0;
    if (n > 0) this.light.position.copy(_b).addScaledVector(_d, -0.022).addScaledVector(UP, 0.002);
  }

  override objects(): THREE.Object3D[] {
    return [...super.objects(), this.root];
  }

  protected override lit(_key: 'channel' | 'ausgang', part: PartInstance): boolean {
    return part.state['on'] === true;
  }

  override dispose(): void {
    this.light?.release();
    this.root.removeFromParent();
    this.beams[0]?.geometry.dispose();
    super.dispose();
  }
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _d = new THREE.Vector3();
