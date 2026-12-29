import * as THREE from 'three/webgpu';
import type { PartInstance, SimEvent } from '../../sim/index.ts';
import { BELLOWS, GUST, SHUT } from '../../sim/parts/blasebalg.ts';
import { ownMaterial } from '../engine-materials.ts';
import { BEFORE, trackMotion } from '../moving.ts';
import { Dice } from '../vfx/index.ts';
import { MechanikView } from './mechanik.ts';

/** Same numbers as in pipeline/parts/b_blasebalg.py: the leather reaches from the bottom board to the hinge. */
const FLOOR = 0.0165;
const LOW = BELLOWS.full - BELLOWS.thick;
const FOLDS = 4;
/** How far the ridges of the folds move outwards when they lie on top of each other. */
const BULGE = 0.007;

/** One vertex of the leather: rest pose, share of the height, direction outwards. */
interface Leather { mesh: THREE.Mesh; to: THREE.Matrix4; rest: Float32Array; nor: Float32Array; pos: THREE.BufferAttribute; prev: THREE.BufferAttribute; normal: THREE.BufferAttribute }

/**
 * Bellows: the top board follows its body, the leather folds up below it. The gust is a smoke ring with a cloud of dust
 * behind it, so that nobody takes it for the steady draught of the fan.
 */
export class BlasebalgView extends MechanikView {
  override readonly iconYaw = -50;
  private leather: Leather[] = [];
  private shown = 0;
  private moving = false;
  private owned: (THREE.Material | THREE.BufferGeometry)[] = [];

  protected override build(part: PartInstance): void {
    this.group.updateMatrixWorld(true);
    this.find('balg')?.traverse((o) => (o as THREE.Mesh).isMesh && this.leather.push(this.take(o as THREE.Mesh)));
    this.shown = 0;
    this.animate(part, 1);
  }

  /** The file is compressed: unpack positions and normals into metres, part space. */
  private take(mesh: THREE.Mesh): Leather {
    const m = this.group.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
    const nm = new THREE.Matrix3().getNormalMatrix(m);
    const geo = mesh.geometry.clone();
    const { position, normal } = mesh.geometry.attributes as { position: THREE.BufferAttribute; normal: THREE.BufferAttribute };
    const n = position.count;
    const rest = new Float32Array(n * 3);
    const nor = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      _v.fromBufferAttribute(position, i).applyMatrix4(m).toArray(rest, i * 3);
      _v.fromBufferAttribute(normal, i).applyMatrix3(nm).normalize().toArray(nor, i * 3);
    }
    const own = (from: Float32Array): THREE.BufferAttribute => new THREE.BufferAttribute(from.slice(), 3);
    const l: Leather = { mesh, to: m.invert(), rest, nor, pos: own(rest), prev: own(rest), normal: own(nor) };
    geo.setAttribute('position', l.pos);
    geo.setAttribute(BEFORE, l.prev);
    geo.setAttribute('normal', l.normal);
    geo.boundingBox = new THREE.Box3(new THREE.Vector3(-0.11, 0, -0.09), new THREE.Vector3(0.11, 0.1, 0.09));
    geo.boundingSphere = geo.boundingBox.getBoundingSphere(new THREE.Sphere());
    mesh.geometry = geo;
    // From now on the vertices are in metres around the origin of the part.
    mesh.matrixAutoUpdate = false;
    mesh.matrix.multiply(l.to);
    mesh.matrixWorldNeedsUpdate = true;
    this.owned.push(geo, trackMotion(ownMaterial<THREE.MeshStandardNodeMaterial>(mesh)));
    return l;
  }

  private fold(druck: number): void {
    const a = SHUT * druck;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    for (const l of this.leather) {
      const { rest, nor } = l;
      const pos = l.pos.array as Float32Array;
      const normal = l.normal.array as Float32Array;
      (l.prev.array as Float32Array).set(pos);
      for (let i = 0; i < rest.length; i += 3) {
        const [x, y, z] = [rest[i]!, rest[i + 1]!, rest[i + 2]!];
        const t = THREE.MathUtils.clamp((y - FLOOR) / (LOW - FLOOR), 0, 1);
        // Where the edge of the top board has gone, and how much height is left here.
        const arm = BELLOWS.front - x;
        const left = (LOW - FLOOR - arm * s) / (LOW - FLOOR);
        const ridge = 1 - Math.abs(2 * ((FOLDS * t) % 1) - 1);
        const out = BULGE * (1 - left) * (ridge - 0.25);
        const r = Math.hypot(x - BELLOWS.cx, z) || 1;
        pos[i] = x + arm * (1 - c) * t + ((x - BELLOWS.cx) / r) * out;
        pos[i + 1] = FLOOR + t * (LOW - FLOOR) * left + (y - FLOOR - t * (LOW - FLOOR));
        pos[i + 2] = z + (z / r) * out;
        _v.set(nor[i]!, nor[i + 1]! / Math.max(0.2, left), nor[i + 2]!).normalize().toArray(normal, i);
      }
      l.pos.needsUpdate = l.prev.needsUpdate = l.normal.needsUpdate = true;
    }
  }

  protected override animate(part: PartInstance, alpha: number): void {
    // The angle of the drawn board, between the last two ticks.
    const board = part.bodies.get('deckel')!;
    const at = board.prevRot;
    const to = board.rb.rotation();
    const druck = angle(part, at) * (1 - alpha) + angle(part, to) * alpha;
    if (Math.abs(druck - this.shown) > 1e-4) {
      this.shown = druck;
      this.fold(druck);
      this.moving = true;
    } else if (this.moving) {
      for (const l of this.leather) {
        (l.prev.array as Float32Array).set(l.pos.array as Float32Array);
        l.prev.needsUpdate = true;
      }
      this.moving = false;
    }
  }

  protected override event(e: SimEvent, part: PartInstance): void {
    if (e.type === 'trigger') this.blow(e.pos, part);
  }

  private blow(at: { x: number; y: number; z: number }, part: PartInstance): void {
    const { fx } = this;
    const d = Dice.at(at, 11);
    const axis = new THREE.Vector3(1, 0, 0).applyQuaternion(_q.copy(part.rot));
    const side = new THREE.Vector3(0, 0, 1).applyQuaternion(_q);
    const v = new THREE.Vector3();
    const p = new THREE.Vector3();
    const white: [number, number, number] = [0.86, 0.85, 0.82];
    const dust: [number, number, number] = [0.66, 0.58, 0.48];
    // The ring: runs ahead and widens on its way.
    const ring = fx.many(34);
    // A tablet gets fewer puffs, so they have to be bigger to close the ring and to be seen from afar.
    const big = Math.sqrt(34 / ring);
    for (let i = 0; i < ring; i++) {
      const a = ((i + d.soft() * 0.3) / ring) * 2 * Math.PI;
      v.set(0, Math.sin(a), 0).addScaledVector(side, Math.cos(a));
      p.copy(at).addScaledVector(v, 0.014);
      fx.puff(p, {
        delay: 0.02, velocity: v.multiplyScalar(0.34).addScaledVector(axis, 3.6), drag: 4.6, life: d.range(0.55, 0.75), size: [0.012 * big, 0.046 * big], opacity: 0.5,
        color: white, rise: 0, turbulence: 0.004,
      });
    }
    // The blast behind it, for as long as it blows.
    for (let i = fx.many(46); i > 0; i--) {
      const t = d.next();
      d.cone(axis, 0.026, v).multiplyScalar(d.range(1.6, 4.4) * (1 - 0.4 * t));
      fx.puff(at, {
        delay: t * GUST.hold, velocity: v, drag: 4.8, life: d.range(0.35, 0.8), size: [0.016 * big, d.range(0.075, 0.13) * big], opacity: 0.26 * big, color: white, rise: 0.01, turbulence: 0.014,
      });
    }
    // What lay on the table in front of it.
    for (let i = fx.many(20); i > 0; i--) {
      const x = d.range(0.05, 0.62);
      p.copy(at).addScaledVector(axis, x).addScaledVector(side, d.soft() * (0.03 + 0.09 * x));
      p.y = part.pos.y + 0.004;
      v.copy(axis).multiplyScalar(d.range(0.5, 1.3) * (1 - 0.7 * x)).addScaledVector(side, d.soft() * 0.12);
      v.y = d.range(0.03, 0.14);
      fx.puff(p, { delay: 0.03 + x * 0.16, velocity: v, drag: 3.4, life: d.range(0.5, 1.1), size: [0.014, d.range(0.05, 0.09)], opacity: 0.17, color: dust, rise: 0.01, turbulence: 0.01 });
    }
  }

  override dispose(): void {
    for (const x of this.owned) x.dispose();
    super.dispose();
  }
}

/** 0…1, how far the board is pressed at a given rotation of its body. */
function angle(part: PartInstance, q: { x: number; y: number; z: number; w: number }): number {
  _q.copy(part.rot).invert().multiply(_r.copy(q as THREE.Quaternion));
  return Math.max(0, (2 * Math.atan2(_q.z, _q.w)) / SHUT);
}

const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _r = new THREE.Quaternion();
