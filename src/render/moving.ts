import * as THREE from 'three/webgpu';
import { T } from './engine-tsl.ts';

/** Meshes whose vertices the CPU writes while they move. They carry their previous shape along for the motion vectors. */

/** Attribute with the positions of the previous frame. */
export const BEFORE = 'vorher';

/** The same node for all, so that materials that differ only in their pictures share a shader. */
const track = T.Fn(() => {
  T.positionPrevious.assign(T.attribute(BEFORE, 'vec3'));
  return T.positionGeometry;
})();

/** Without this the temporal filter would take a bending mesh for a standing one. The geometry needs the attribute. */
export function trackMotion<M extends THREE.MeshStandardNodeMaterial>(m: M): M {
  m.positionNode = track;
  return m;
}

/**
 * Splits all edges longer than `max` metres, so that a flat surface can be bent; `scale` = metres per unit of the geometry.
 * The files for tablets are simplified, there a stretched cloth may consist of a few long triangles. Neighbours split a
 * shared edge alike, so no cracks appear. Returns the same geometry if there is nothing to do.
 */
export function subdivide(geo: THREE.BufferGeometry, scale: THREE.Vector3, max: number): THREE.BufferGeometry {
  const names = Object.keys(geo.attributes);
  const sizes = names.map((n) => geo.getAttribute(n).itemSize);
  const data = names.map((n, k) => {
    const a = geo.getAttribute(n);
    const out: number[] = [];
    for (let i = 0; i < a.count; i++) for (let c = 0; c < sizes[k]!; c++) out.push(a.getComponent(i, c));
    return out;
  });
  const pos = data[names.indexOf('position')]!;
  let count = pos.length / 3;
  let index: number[] = geo.index ? Array.from(geo.index.array) : Array.from({ length: count }, (_, i) => i);
  const long = (a: number, b: number): boolean =>
    Math.hypot((pos[a * 3]! - pos[b * 3]!) * scale.x, (pos[a * 3 + 1]! - pos[b * 3 + 1]!) * scale.y, (pos[a * 3 + 2]! - pos[b * 3 + 2]!) * scale.z) > max;
  let changed = false;
  for (let pass = 0; pass < 8; pass++) {
    const mids = new Map<string, number>();
    const mid = (a: number, b: number): number => {
      if (!long(a, b)) return -1;
      const key = a < b ? `${a},${b}` : `${b},${a}`;
      let m = mids.get(key);
      if (m === undefined) {
        mids.set(key, (m = count++));
        data.forEach((d, k) => {
          const n = sizes[k]!;
          for (let c = 0; c < n; c++) d.push((d[a * n + c]! + d[b * n + c]!) / 2);
        });
      }
      return m;
    };
    const next: number[] = [];
    for (let t = 0; t < index.length; t += 3) {
      let v = [index[t]!, index[t + 1]!, index[t + 2]!] as const;
      let m = [mid(v[0], v[1]), mid(v[1], v[2]), mid(v[2], v[0])] as const;
      const n = m.filter((x) => x >= 0).length;
      // Turn the triangle until the first edge is split, and with two splits the third is the whole one.
      for (let k = 0; k < 2 && n > 0 && n < 3 && !(m[0] >= 0 && m[2] < 0); k++) {
        v = [v[1], v[2], v[0]];
        m = [m[1], m[2], m[0]];
      }
      const [a, b, c] = v;
      if (n === 0) next.push(a, b, c);
      else if (n === 1) next.push(a, m[0], c, m[0], b, c);
      else if (n === 2) next.push(m[0], b, m[1], a, m[0], m[1], a, m[1], c);
      else next.push(a, m[0], m[2], m[0], b, m[1], m[2], m[1], c, m[0], m[1], m[2]);
    }
    index = next;
    if (!mids.size) break;
    changed = true;
  }
  if (!changed) return geo;
  const out = new THREE.BufferGeometry();
  names.forEach((n, k) => out.setAttribute(n, new THREE.BufferAttribute(new Float32Array(data[k]!), sizes[k]!)));
  out.setIndex(index);
  out.computeBoundingSphere();
  out.computeBoundingBox();
  return out;
}

/** The same sphere that three finds, straight from the numbers: in a blossom with thousands of vertices this is worth it in every frame. */
export function sphereOf(pos: Float32Array, out: THREE.Sphere): THREE.Sphere {
  let [x0, y0, z0, x1, y1, z1] = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i]!, y = pos[i + 1]!, z = pos[i + 2]!;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  const cx = (x0 + x1) * 0.5, cy = (y0 + y1) * 0.5, cz = (z0 + z1) * 0.5;
  let far = 0;
  for (let i = 0; i < pos.length; i += 3) {
    const x = cx - pos[i]!, y = cy - pos[i + 1]!, z = cz - pos[i + 2]!, d = x * x + y * y + z * z;
    if (d > far) far = d;
  }
  out.center.set(cx, cy, cz);
  out.radius = Math.sqrt(far);
  return out;
}

/** Position, previous position and normal of `count` vertices; `write` fills them, `still` ends a movement. */
export class Moving {
  readonly geometry = new THREE.BufferGeometry();
  readonly pos: Float32Array;
  readonly nor: Float32Array;
  private a: Record<'pos' | 'prev' | 'nor', THREE.BufferAttribute>;
  private moved = false;
  private first = true;

  constructor(count: number, index: number[], uv: Float32Array) {
    const attr = (): THREE.BufferAttribute => new THREE.BufferAttribute(new Float32Array(count * 3), 3);
    this.a = { pos: attr(), prev: attr(), nor: attr() };
    this.pos = this.a.pos.array as Float32Array;
    this.nor = this.a.nor.array as Float32Array;
    this.geometry.setAttribute('position', this.a.pos);
    this.geometry.setAttribute(BEFORE, this.a.prev);
    this.geometry.setAttribute('normal', this.a.nor);
    this.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    this.geometry.setIndex(index);
  }

  write(fill: () => void): void {
    const prev = this.a.prev.array as Float32Array;
    if (!this.first) prev.set(this.pos);
    fill();
    if (this.first) prev.set(this.pos);
    this.moved = !this.first;
    this.first = false;
    const { pos, prev: before, nor } = this.a;
    pos.needsUpdate = before.needsUpdate = nor.needsUpdate = true;
    sphereOf(this.pos, this.geometry.boundingSphere ??= new THREE.Sphere());
  }

  still(): void {
    if (!this.moved) return;
    (this.a.prev.array as Float32Array).set(this.pos);
    this.a.prev.needsUpdate = true;
    this.moved = false;
  }
}

export interface SpringOptions {
  count: number;
  /** Radius of the coil and of the wire. */
  r: number;
  wire: number;
  turns: number;
  /** Rings per turn and corners of the wire. */
  per?: number;
  sides?: number;
  color?: THREE.ColorRepresentation;
}

let steel: THREE.MeshStandardNodeMaterial | null = null;

/** Coil springs in one mesh. Create them in `load()`, call `set` for each and then `commit()` every frame. */
export class Springs {
  readonly mesh: THREE.Mesh;
  private data: Moving;
  private at: Float64Array;
  private dirty = true;
  private o: Required<Omit<SpringOptions, 'color'>>;
  private stations: number;
  /** Middle of the wire and direction outwards at every station of the coil at hand; cosines and sines that never change. */
  private mid: Float64Array;
  private out: Float64Array;
  private turn: Float64Array;
  private rim: Float64Array;

  constructor(o: SpringOptions) {
    this.o = { per: 14, sides: 6, ...o };
    const { count, turns, per, sides } = this.o;
    this.stations = Math.round(turns * per) + 5;
    this.at = new Float64Array(count * 8);
    this.mid = new Float64Array(this.stations * 3);
    this.out = new Float64Array(this.stations * 3);
    const circle = (steps: number, angle: (i: number) => number): Float64Array =>
      Float64Array.from({ length: steps * 2 }, (_, k) => (k & 1 ? Math.sin(angle(k >> 1)) : Math.cos(angle(k >> 1))));
    const coils = this.stations - 5;
    this.turn = circle(this.stations, (i) => (2 * Math.PI * turns * Math.min(coils, Math.max(0, i - 2))) / coils);
    this.rim = circle(sides, (j) => (2 * Math.PI * j) / sides);
    const n = this.stations * sides;
    const index: number[] = [];
    for (let s = 0; s < count; s++) for (let i = 0; i < this.stations - 1; i++) for (let j = 0; j < sides; j++) {
      const a = s * n + i * sides + j;
      const b = s * n + i * sides + ((j + 1) % sides);
      index.push(a, b, a + sides, b, b + sides, a + sides);
    }
    this.data = new Moving(count * n, index, new Float32Array(count * n * 2));
    if (!steel) {
      steel = trackMotion(new THREE.MeshStandardNodeMaterial({ color: 0xb4b2ae, metalness: 1, roughness: 0.3 }));
      steel.name = 'Federstahl';
    }
    this.mesh = new THREE.Mesh(this.data.geometry, steel);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
  }

  /** Spring i from a to b (space of the mesh's parent); lead = length of straight wire before and after the coils. */
  set(i: number, a: readonly number[], b: readonly number[], lead0 = 0, lead1 = 0): void {
    const v = [a[0]!, a[1]!, a[2]!, b[0]!, b[1]!, b[2]!, lead0, lead1];
    for (let k = 0; k < 8; k++) {
      // Swings that fade away would otherwise keep the processor busy long after they can be seen.
      if (Math.abs(this.at[i * 8 + k]! - v[k]!) < 2e-5) continue;
      this.at[i * 8 + k] = v[k]!;
      this.dirty = true;
    }
  }

  commit(): void {
    if (!this.dirty) return this.data.still();
    this.dirty = false;
    this.data.write(() => {
      for (let i = 0; i < this.o.count; i++) this.coil(i);
    });
  }

  private coil(q: number): void {
    const { r, wire, turns, sides } = this.o;
    const n = this.stations;
    const v = this.at.subarray(q * 8, q * 8 + 8);
    _a.set(v[0]!, v[1]!, v[2]!);
    _d.set(v[3]!, v[4]!, v[5]!).sub(_a);
    const l = _d.length() || 1e-6;
    _d.divideScalar(l);
    if (Math.abs(_d.y) < 0.9) _u.set(0, 1, 0);
    else _u.set(1, 0, 0);
    _u.addScaledVector(_d, -_u.dot(_d)).normalize();
    _v.crossVectors(_d, _u);
    const inner = l - v[6]! - v[7]!;
    const coils = n - 5;
    const { mid, out, turn, rim } = this;
    for (let i = 0; i < n; i++) {
      const t = Math.min(coils, Math.max(0, i - 2)) / coils;
      const s = i === 0 ? 0 : i === n - 1 ? l : i === 1 ? v[6]! * 0.98 : i === n - 2 ? l - v[7]! * 0.98 : v[6]! + inner * t;
      const w = Math.min(1, (t * turns) / 0.4, ((1 - t) * turns) / 0.4);
      _r.copy(_u).multiplyScalar(turn[i * 2]!).addScaledVector(_v, turn[i * 2 + 1]!).toArray(out, i * 3);
      _p.copy(_a).addScaledVector(_d, s).addScaledVector(_r, (r - wire) * w * (2 - w)).toArray(mid, i * 3);
    }
    const { pos, nor } = this.data;
    for (let i = 0; i < n; i++) {
      _p.fromArray(mid, Math.max(0, i - 1) * 3);
      _t.fromArray(mid, Math.min(n - 1, i + 1) * 3).sub(_p).normalize();
      _p.fromArray(mid, i * 3);
      _r.fromArray(out, i * 3);
      _r.addScaledVector(_t, -_r.dot(_t)).normalize();
      _b.crossVectors(_t, _r);
      for (let j = 0; j < sides; j++) {
        const [c, s] = [rim[j * 2]!, rim[j * 2 + 1]!];
        const o = ((q * n + i) * sides + j) * 3;
        const [x, y, z] = [_r.x * c + _b.x * s, _r.y * c + _b.y * s, _r.z * c + _b.z * s];
        nor[o] = x;
        nor[o + 1] = y;
        nor[o + 2] = z;
        pos[o] = _p.x + x * wire;
        pos[o + 1] = _p.y + y * wire;
        pos[o + 2] = _p.z + z * wire;
      }
    }
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.data.geometry.dispose();
  }
}
const [_a, _b, _d, _p, _r, _t, _u, _v] = Array.from({ length: 8 }, () => new THREE.Vector3()) as [
  THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3,
];

/** Many copies of one rigid mesh of a GLB in a single mesh; every copy has its own motion vectors. */
export class Copies {
  readonly mesh: THREE.Mesh;
  private data: Moving;
  private base: { pos: Float32Array; nor: Float32Array };
  private at: Float64Array;
  private dirty = true;

  /** `template` is taken out of the scene. `space` = its joint: matrices given to `set` place that frame. */
  constructor(template: THREE.Mesh, space: THREE.Object3D, private count: number) {
    space.updateWorldMatrix(true, true);
    const m = space.matrixWorld.clone().invert().multiply(template.matrixWorld);
    const nm = new THREE.Matrix3().getNormalMatrix(m);
    const g = template.geometry;
    const n = g.attributes['position']!.count;
    this.base = { pos: new Float32Array(n * 3), nor: new Float32Array(n * 3) };
    const uv = new Float32Array(count * n * 2);
    const index: number[] = [];
    for (let i = 0; i < n; i++) {
      _a.fromBufferAttribute(g.attributes['position']!, i).applyMatrix4(m).toArray(this.base.pos, i * 3);
      _a.fromBufferAttribute(g.attributes['normal']!, i).applyMatrix3(nm).normalize().toArray(this.base.nor, i * 3);
      for (let c = 0; c < count; c++) uv.set([g.attributes['uv']!.getX(i), g.attributes['uv']!.getY(i)], (c * n + i) * 2);
    }
    for (let c = 0; c < count; c++) for (let i = 0; i < g.index!.count; i++) index.push(c * n + g.index!.getX(i));
    this.data = new Moving(count * n, index, uv);
    this.at = new Float64Array(count * 16);
    this.mesh = new THREE.Mesh(this.data.geometry, trackMotion((template.material as THREE.MeshStandardNodeMaterial).clone()));
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    template.removeFromParent();
  }

  set(i: number, m: THREE.Matrix4): void {
    for (let k = 0; k < 16; k++) {
      if (Math.abs(this.at[i * 16 + k]! - m.elements[k]!) < 1e-7) continue;
      this.at[i * 16 + k] = m.elements[k]!;
      this.dirty = true;
    }
  }

  commit(): void {
    if (!this.dirty) return this.data.still();
    this.dirty = false;
    this.data.write(() => {
      const { pos, nor } = this.base;
      const n = pos.length / 3;
      for (let c = 0; c < this.count; c++) {
        const e = this.at.subarray(c * 16, c * 16 + 16);
        for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) {
          const o = (c * n + i) * 3 + k;
          this.data.pos[o] = e[k]! * pos[i * 3]! + e[4 + k]! * pos[i * 3 + 1]! + e[8 + k]! * pos[i * 3 + 2]! + e[12 + k]!;
          this.data.nor[o] = e[k]! * nor[i * 3]! + e[4 + k]! * nor[i * 3 + 1]! + e[8 + k]! * nor[i * 3 + 2]!;
        }
      }
    });
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.data.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

let twine: THREE.MeshStandardNodeMaterial | null = null;

/** Thin taut cords between two points each, in one mesh. For anything thicker than 2 mm take a Rope. */
export class Cords {
  readonly mesh: THREE.Mesh;
  private data: Moving;
  private at: Float64Array;
  private dirty = true;

  constructor(private count: number, private r: number) {
    const index: number[] = [];
    for (let c = 0; c < count; c++) for (let j = 0; j < 6; j++) {
      const [a, b] = [c * 12 + j, c * 12 + ((j + 1) % 6)];
      index.push(a, b, a + 6, b, b + 6, a + 6);
    }
    this.data = new Moving(count * 12, index, new Float32Array(count * 24));
    this.at = new Float64Array(count * 6);
    if (!twine) {
      twine = trackMotion(new THREE.MeshStandardNodeMaterial({ color: 0xa98a5c, roughness: 0.8 }));
      // twist of the strands: dark grooves running around the cord
      const p = T.positionGeometry;
      twine.colorNode = T.vec3(0.40, 0.265, 0.125).mul(T.sin(p.y.mul(2600).add(p.x.add(p.z).mul(1700))).mul(0.28).add(0.85));
      twine.name = 'Schnur';
    }
    this.mesh = new THREE.Mesh(this.data.geometry, twine);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
  }

  set(i: number, a: THREE.Vector3, b: THREE.Vector3): void {
    [a.x, a.y, a.z, b.x, b.y, b.z].forEach((v, k) => {
      if (Math.abs(this.at[i * 6 + k]! - v) < 1e-7) return;
      this.at[i * 6 + k] = v;
      this.dirty = true;
    });
  }

  commit(): void {
    if (!this.dirty) return this.data.still();
    this.dirty = false;
    this.data.write(() => {
      for (let c = 0; c < this.count; c++) {
        _a.fromArray(this.at, c * 6);
        _d.fromArray(this.at, c * 6 + 3).sub(_a).normalize();
        _u.set(1, 0, 0).cross(_d).normalize();
        _v.crossVectors(_d, _u);
        for (let j = 0; j < 12; j++) {
          const t = ((j % 6) / 6) * 2 * Math.PI;
          _r.copy(_u).multiplyScalar(Math.cos(t)).addScaledVector(_v, Math.sin(t)).toArray(this.data.nor, (c * 12 + j) * 3);
          _p.fromArray(this.at, c * 6 + (j < 6 ? 0 : 3)).addScaledVector(_r, this.r).toArray(this.data.pos, (c * 12 + j) * 3);
        }
      }
    });
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.data.geometry.dispose();
  }
}
