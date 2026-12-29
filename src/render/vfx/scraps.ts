import * as THREE from 'three/webgpu';
import { TABLE } from '../../sim/index.ts';
import { makeGlass, markEffect } from '../engine-materials.ts';
import { T } from '../engine-tsl.ts';
import type { N } from '../engine-tsl.ts';
import type { Air } from './air.ts';
import type { Vec } from './pool.ts';

/** papier: torn shreds · konfetti: punched discs and strips · gold: metal foil · latex: pieces of a balloon · wasser: drops */
export type ScrapKind = 'papier' | 'konfetti' | 'gold' | 'latex' | 'wasser';

export interface ScrapOptions {
  velocity: Vec;
  /** Edge length in metres. */
  size: number;
  color: THREE.ColorRepresentation;
  /** Normal of the piece at birth; random if left out. */
  normal?: Vec;
  /** Seconds until it has vanished. */
  life?: number;
  delay?: number;
}

interface Piece {
  p: THREE.Vector3; v: THREE.Vector3; q: THREE.Quaternion; spin: THREE.Vector3;
  size: number; age: number; life: number; phase: number; rest: boolean; aspect: number;
}

interface Kind { capacity: number; fall: number; flutter: number; rough: number }
const KINDS: Record<ScrapKind, Kind> = {
  papier: { capacity: 140, fall: 1.1, flutter: 1, rough: 0.8 },
  konfetti: { capacity: 420, fall: 0.66, flutter: 1.2, rough: 0.55 },
  gold: { capacity: 420, fall: 0.75, flutter: 1.4, rough: 0.24 },
  latex: { capacity: 48, fall: 2.6, flutter: 0.3, rough: 0.25 },
  wasser: { capacity: 60, fall: 40, flutter: 0, rough: 0.03 },
};

/** One kind of loose bits: real little meshes with light, shadow and motion blur, moved on the CPU. */
class Batch {
  readonly mesh: THREE.InstancedMesh;
  private pieces: Piece[] = [];

  constructor(readonly kind: ScrapKind, private air: Air) {
    const k = KINDS[kind];
    let geo: THREE.BufferGeometry;
    let mat: THREE.Material;
    if (kind === 'wasser') {
      geo = new THREE.SphereGeometry(0.5, 14, 10);
      mat = dropMaterial();
    } else {
      geo = kind === 'latex' ? rag() : kind === 'papier' ? torn() : patch(1, 0.16);
      const m = new THREE.MeshPhysicalNodeMaterial({ color: 0xffffff, roughness: k.rough, metalness: kind === 'gold' ? 1 : 0, side: THREE.DoubleSide });
      if (kind === 'latex') {
        m.clearcoat = 1;
        m.clearcoatRoughness = 0.08;
        // thin rubber: light comes through from behind
        (m as N).emissiveNode = T.varyingProperty('vec3', 'vInstanceColor').mul(0.10);
      }
      // foil always catches some light from somewhere: without it half of the leaves would tumble down black
      if (kind === 'gold') (m as N).emissiveNode = T.varyingProperty('vec3', 'vInstanceColor').mul(0.35);
      mat = m;
    }
    mat.name = `Fetzen ${kind}`;
    this.mesh = new THREE.InstancedMesh(geo, mat, k.capacity);
    this.mesh.name = mat.name;
    this.mesh.setColorAt(0, new THREE.Color(1, 1, 1)); // creates the attribute before the shader is built
    for (let i = 0; i < k.capacity; i++) this.mesh.setMatrixAt(i, _m.makeScale(0, 0, 0));
    this.mesh.count = 1;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    markEffect(this.mesh);
    this.mesh.castShadow = kind !== 'wasser';
    this.mesh.receiveShadow = true;
  }

  add(at: Vec, o: ScrapOptions): void {
    const { dice } = this.air;
    const k = KINDS[this.kind];
    if (this.pieces.length >= k.capacity) this.remove(0);
    const n = new THREE.Vector3(o.normal?.x ?? dice.soft(), o.normal?.y ?? dice.soft(), o.normal?.z ?? dice.soft()).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(UP, n);
    q.multiply(_q.setFromAxisAngle(UP, dice.next() * 6.28));
    this.pieces.push({
      p: new THREE.Vector3(at.x, at.y, at.z), v: new THREE.Vector3(o.velocity.x, o.velocity.y, o.velocity.z), q,
      spin: new THREE.Vector3(dice.soft(), dice.soft(), dice.soft()).multiplyScalar(this.kind === 'latex' ? 14 : 26),
      size: o.size, age: -(o.delay ?? 0), life: o.life ?? 24, phase: dice.next() * 6.28, rest: false,
      aspect: this.kind === 'konfetti' && dice.next() < 0.45 ? 0.35 : this.kind === 'latex' ? dice.range(0.45, 1.2) : dice.range(0.75, 1.15),
    });
    this.mesh.setColorAt(this.pieces.length - 1, _col.set(o.color));
    this.mesh.instanceColor!.needsUpdate = true;
  }

  private remove(i: number): void {
    // keep the colours in step with the pieces
    const last = this.pieces.length - 1;
    if (i !== last) {
      this.mesh.getColorAt(last, _col);
      this.mesh.setColorAt(i, _col);
      this.mesh.instanceColor!.needsUpdate = true;
      this.pieces[i] = this.pieces[last]!;
    }
    this.pieces.pop();
  }

  clear(): void {
    this.pieces = [];
    this.mesh.visible = false;
  }

  update(dt: number): void {
    const k = KINDS[this.kind];
    const { pieces, mesh } = this;
    const steps = Math.max(1, Math.ceil(dt / 0.012));
    const h = dt / steps;
    // Once all of them lie still, shadows and buffers may stay as they are.
    let stir = pieces.length !== mesh.count || !mesh.visible;
    for (let i = pieces.length - 1; i >= 0; i--) {
      const s = pieces[i]!;
      s.age += dt;
      if (s.age > s.life) {
        this.remove(i);
        stir = true;
        continue;
      }
      if (!s.rest || s.life - s.age < 1.5) stir = true;
      if (s.age < 0 || s.rest || dt === 0) continue;
      for (let n = 0; n < steps; n++) {
        const speed = s.v.length();
        // Quadratic drag that settles at the falling speed of the material. Confetti rides on the gust that fired it.
        const gust = this.kind === 'konfetti' ? Math.min(1, 0.11 + (s.age / 0.75) ** 2) : 1;
        s.v.multiplyScalar(1 / (1 + ((gust * 9.81) / (k.fall * k.fall)) * speed * h));
        s.v.y -= 9.81 * h;
        if (k.flutter) {
          const a = s.phase + s.age * 9;
          s.v.x += Math.sin(a) * k.flutter * 3.2 * h;
          s.v.z += Math.cos(a * 0.83 + 1) * k.flutter * 3.2 * h;
        }
        s.p.addScaledVector(s.v, h);
        const onTable = Math.abs(s.p.x) < TABLE.hx && Math.abs(s.p.z) < TABLE.hz;
        const floor = onTable && s.p.y > -0.08 ? 0.0007 : -0.899;
        if (s.p.y < floor) {
          if (this.kind === 'wasser') {
            s.age = s.life;
            break;
          }
          s.p.y = floor + (s.phase / 6.28) * 0.0012;
          s.rest = true;
          // comes to lie flat, a little askew
          _e.set((s.phase - 3.1) * 0.05, s.phase * 5, Math.sin(s.phase * 7) * 0.12);
          s.q.setFromEuler(_e);
          break;
        }
      }
      if (!s.rest) {
        const calm = 1 / (1 + s.age * 1.2);
        _v.copy(s.spin).multiplyScalar(calm * dt);
        const l = _v.length();
        if (l > 1e-6) s.q.premultiply(_q.setFromAxisAngle(_v.divideScalar(l), l));
      }
    }
    mesh.visible = pieces.length > 0;
    mesh.count = Math.max(1, pieces.length);
    if (!stir) return;
    pieces.forEach((s, i) => {
      let size = s.age < 0 ? 0 : s.size;
      // torn rubber snaps together within a few hundredths of a second
      if (this.kind === 'latex') size *= 0.42 + 0.58 * Math.exp(-Math.max(0, s.age) * 32);
      size *= Math.min(1, (s.life - s.age) / 1.5);
      if (this.kind === 'wasser') {
        // drawn out along its path
        const v = s.v.length();
        if (v > 0.05) s.q.setFromUnitVectors(UP, _v.copy(s.v).divideScalar(v));
        const long = 1 + Math.min(1.6, v * 0.7);
        _s.set(size / Math.sqrt(long), size * long, size / Math.sqrt(long));
      }
      else _s.set(size, size, size * s.aspect);
      mesh.setMatrixAt(i, _m.compose(s.p, s.q, _s));
    });
    if (pieces.length) mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}

let sheen: N = null;
/** Water in the shape of a drop, for instanced meshes with a colour per instance. All of them share one shader. */
export function dropMaterial(): THREE.Material {
  const mat = makeGlass({ thickness: 0.004, ior: 1.33 });
  if (!sheen) {
    // A drop shows the whole bright room upside down, squeezed into its rim. Refraction alone would leave it invisible.
    const facing = T.normalView.normalize().dot(T.positionViewDirection).abs();
    const window = T.normalView.normalize().dot(T.vec3(-0.45, 0.62, 0.64)).smoothstep(0.9, 0.97);
    sheen = T.vec3(0.86, 0.94, 1).mul(facing.oneMinus().pow(2.5).mul(0.5).add(window.mul(1.6)));
  }
  (mat as N).emissiveNode = sheen;
  return mat;
}

/** Slightly domed square, lying in the XZ plane. */
function patch(size: number, bend: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(size, size, 4, 4).rotateX(-Math.PI / 2);
  const p = g.attributes['position'] as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) p.setY(i, bend * (0.16 - 0.5 * (p.getX(i) ** 2 + 0.35 * p.getZ(i) ** 2)));
  g.computeVertexNormals();
  return g;
}

/** Torn piece of a balloon: still a part of the sphere, with a wavy outline that runs out into tips. */
function rag(): THREE.BufferGeometry {
  const [around, rings] = [30, 5];
  const pos: number[] = [0, 0.13, 0];
  const index: number[] = [];
  for (let i = 1; i <= rings; i++) for (let j = 0; j < around; j++) {
    const a = (j / around) * Math.PI * 2;
    const edge = 0.44 * (1 + 0.30 * Math.sin(2 * a + 0.6) + 0.24 * Math.sin(3 * a + 1.9) + 0.13 * Math.sin(7 * a) + 0.07 * Math.sin(12 * a + 1));
    const r = (edge * i) / rings;
    const [x, z] = [r * Math.cos(a), r * Math.sin(a)];
    pos.push(x, 0.13 - 0.62 * (x * x + z * z), z);
  }
  const at = (i: number, j: number): number => (i === 0 ? 0 : 1 + (i - 1) * around + (j % around));
  for (let i = 0; i < rings; i++) for (let j = 0; j < around; j++) {
    if (i > 0) index.push(at(i, j), at(i, j + 1), at(i + 1, j));
    index.push(at(i, j + 1), at(i + 1, j + 1), at(i + 1, j));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** Ragged shred of paper. */
function torn(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const r = [0.52, 0.38, 0.55, 0.41, 0.5, 0.33, 0.47, 0.42, 0.56, 0.36, 0.49];
  r.forEach((v, i) => {
    const a = (i / r.length) * Math.PI * 2;
    if (i === 0) s.moveTo(v * Math.cos(a), v * Math.sin(a) * 0.8);
    else s.lineTo(v * Math.cos(a), v * Math.sin(a) * 0.8);
  });
  const g = new THREE.ShapeGeometry(s, 1).rotateX(-Math.PI / 2);
  const p = g.attributes['position'] as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) p.setY(i, 0.12 * Math.sin(p.getX(i) * 5) - 0.2 * p.getZ(i) ** 2);
  g.computeVertexNormals();
  return g;
}

export class Scraps {
  readonly objects: THREE.Object3D[];
  private batches: Record<ScrapKind, Batch>;

  constructor(air: Air) {
    this.batches = Object.fromEntries((Object.keys(KINDS) as ScrapKind[]).map((k) => [k, new Batch(k, air)])) as Record<ScrapKind, Batch>;
    this.objects = Object.values(this.batches).map((b) => b.mesh);
  }

  add(kind: ScrapKind, at: Vec, o: ScrapOptions): void {
    this.batches[kind].add(at, o);
  }

  update(dt: number): void {
    for (const b of Object.values(this.batches)) b.update(dt);
  }

  clear(): void {
    for (const b of Object.values(this.batches)) b.clear();
  }

  dispose(): void {
    for (const b of Object.values(this.batches)) b.dispose();
  }
}

const UP = new THREE.Vector3(0, 1, 0);
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();
const _col = new THREE.Color();
