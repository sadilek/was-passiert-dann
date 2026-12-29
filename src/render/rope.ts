import * as THREE from 'three/webgpu';
import { T } from './engine-tsl.ts';
import type { N } from './engine-tsl.ts';
import { BEFORE, trackMotion } from './moving.ts';

/**
 * Ropes, cords and threads for the views of ALL families (owner: parts B; weight, hammer and pulley use it, meant for
 * the balloon string as well).
 *
 *   const rope = new Rope({ style: 'hanf', radius: 0.004, length: 1.4 });      // in load(); length = longest it will get
 *   parent.add(rope.mesh);
 *   rope.set(points);                                                          // every frame, [x,y,z, x,y,z, …] in the parent's space
 *   rope.dispose();                                                            // in dispose()
 *
 * `set` costs nothing while the points stay the same. The strands are real geometry, laid at a fixed distance from the
 * FIRST point: start the list where the rope is tied to something, then it slides correctly over rollers. Deformation
 * writes motion vectors. Use `smooth: true` if the points are few and the rope should run through them as a curve.
 *
 *   const soft = new SoftRope(points, { floor: 0.004 });                       // free fall of a cut rope, for display only
 *   soft.pin(0, x, y, z); soft.step(dt); rope.set(soft.points);
 *
 * `noose(…)` gives the points of a knot around an eye, to be put in front of the points of the rope.
 *
 * Styles: hanf (three-strand hemp), zwirn (waxed thread, pale), garn (red and white baker's twine), kordel (dark cord).
 */
export type RopeStyle = 'hanf' | 'zwirn' | 'garn' | 'kordel';

interface Look {
  /** Strands, colour per strand (linear), length of one turn in radii, rings per turn, stray fibres per metre, their length in radii. */
  colors: [number, number, number][];
  pitch: number;
  rings: number;
  fuzz: number;
  fibre: number;
  rough: number;
}
const HEMP: [number, number, number] = [0.42, 0.285, 0.145];
const LOOKS: Record<RopeStyle, Look> = {
  hanf: { colors: [HEMP, HEMP, HEMP], pitch: 6.5, rings: 12, fuzz: 1500, fibre: 1.15, rough: 0.86 },
  zwirn: { colors: [[0.62, 0.52, 0.36], [0.58, 0.48, 0.33], [0.62, 0.52, 0.36]], pitch: 7.5, rings: 9, fuzz: 260, fibre: 1.1, rough: 0.6 },
  garn: { colors: [[0.72, 0.67, 0.57], [0.5, 0.045, 0.03], [0.72, 0.67, 0.57]], pitch: 7, rings: 9, fuzz: 420, fibre: 1.2, rough: 0.78 },
  kordel: { colors: [[0.11, 0.022, 0.016], [0.13, 0.027, 0.019], [0.11, 0.022, 0.016]], pitch: 6.5, rings: 9, fuzz: 200, fibre: 0.7, rough: 0.7 },
};

export interface RopeOptions {
  style?: RopeStyle;
  radius: number;
  /** Longest length in metres; decides the number of vertices. */
  length: number;
  /** Run a curve through the points instead of straight lines between them. */
  smooth?: boolean;
}

const LOBE = 5; // vertices across one strand
const TUFT = 54; // fibres at a frayed end

/** Repeatable pseudo-random numbers 0…1. */
const rnd = (i: number, k: number): number => {
  const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

export class Rope {
  readonly mesh: THREE.Mesh;
  /** 0 = clean end, 1 = torn: strands open up and fibres stick out. Index 0 = first point, 1 = last point. */
  fray: [number, number] = [0, 0];
  /** Length of charred rope at each end in metres. */
  char: [number, number] = [0, 0];

  private look: Look;
  private r: number;
  private smooth: boolean;
  private step: number;
  private rings: number;
  private sides: number;
  private profile: { x: number; y: number; nx: number; ny: number; nz: number }[] = [];
  private fibres: number;
  private pos: THREE.BufferAttribute;
  private prev: THREE.BufferAttribute;
  private nor: THREE.BufferAttribute;
  private col: THREE.BufferAttribute;
  private key: number[] = [];
  private moved = false;
  private tubeIndex: number;

  constructor(o: RopeOptions) {
    this.look = LOOKS[o.style ?? 'hanf'];
    const { look } = this;
    this.r = o.radius;
    this.smooth = o.smooth ?? false;
    this.step = (look.pitch * o.radius) / look.rings;
    this.rings = Math.max(4, Math.ceil(o.length / this.step) + 2);
    const n = look.colors.length;
    this.sides = n * LOBE;
    // Strands of radius a around the axis, touching each other. The surface leans with the twist, and so do its normals.
    const a = o.radius / (1 + 1 / Math.sin(Math.PI / n));
    const c = o.radius - a;
    const turn = (2 * Math.PI) / (look.pitch * o.radius);
    for (let k = 0; k < n; k++) {
      const m = (2 * Math.PI * k) / n;
      for (let i = 0; i < LOBE; i++) {
        const t = m + (((i / (LOBE - 1)) * 2 - 1) * 100 * Math.PI) / 180;
        const x = c * Math.cos(m) + a * Math.cos(t);
        const y = c * Math.sin(m) + a * Math.sin(t);
        const nz = turn * (x * Math.sin(t) - y * Math.cos(t));
        const l = Math.hypot(1, nz);
        this.profile.push({ x, y, nx: Math.cos(t) / l, ny: Math.sin(t) / l, nz: nz / l });
      }
    }
    this.fibres = Math.round(look.fuzz * o.length) + 2 * TUFT;
    const tube = this.rings * (this.sides + 1) + 2;
    const count = tube + this.fibres * 5;
    const attr = (size: number): THREE.BufferAttribute => new THREE.BufferAttribute(new Float32Array(count * size), size);
    this.pos = attr(3);
    this.prev = attr(3);
    this.nor = attr(3);
    this.col = attr(3);
    const uv = new Float32Array(count * 2);
    const index: number[] = [];
    for (let f = 0; f < this.fibres; f++) {
      const b = tube + f * 5;
      index.push(b, b + 1, b + 2, b + 2, b + 1, b + 3, b + 2, b + 3, b + 4);
      for (let k = 0; k < 5; k++) uv.set([0.5 / n + 0.01 * k, f * 0.37], (b + k) * 2);
    }
    this.tubeIndex = index.length;
    const w = this.sides + 1;
    for (let i = 0; i < this.rings; i++) {
      for (let j = 0; j < w; j++) {
        const lobe = Math.floor((j % this.sides) / LOBE);
        const across = j === this.sides ? 1 : (lobe + ((j % LOBE) / (LOBE - 1)) * 0.98 + 0.01) / n;
        uv.set([across, (i * this.step) / (this.r * 8)], (i * w + j) * 2);
        if (i < this.rings - 1 && j < this.sides) {
          const p = i * w + j;
          index.push(p, p + 1, p + w, p + 1, p + w + 1, p + w);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', this.pos);
    g.setAttribute(BEFORE, this.prev);
    g.setAttribute('normal', this.nor);
    g.setAttribute('ropeColor', this.col);
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    // End caps are fans that move along with the number of used rings, so they come last.
    g.setIndex(new THREE.BufferAttribute(new Uint32Array([...index, ...new Array<number>(this.sides * 6).fill(0)]), 1));
    g.boundingSphere = new THREE.Sphere();
    this.mesh = new THREE.Mesh(g, material(o.style ?? 'hanf'));
    this.mesh.name = 'Seil';
    this.mesh.castShadow = this.mesh.receiveShadow = true;
  }

  /** points: polyline [x, y, z, …] in the space of the mesh's parent. */
  set(points: ArrayLike<number>): void {
    const [f0, f1] = this.fray;
    const [c0, c1] = this.char;
    const key = this.key;
    const n = points.length;
    let same = key.length === n + 4 && key[n] === f0 && key[n + 1] === f1 && key[n + 2] === c0 && key[n + 3] === c1;
    for (let i = 0; same && i < n; i++) same = Math.abs(key[i]! - points[i]!) < 1e-7;
    if (same) {
      if (this.moved) {
        (this.prev.array as Float32Array).set(this.pos.array);
        this.prev.needsUpdate = true;
        this.moved = false;
      }
      return;
    }
    const first = key.length === 0;
    key.length = n + 4;
    for (let i = 0; i < n; i++) key[i] = points[i]!;
    key[n] = f0;
    key[n + 1] = f1;
    key[n + 2] = c0;
    key[n + 3] = c1;
    if (!first) (this.prev.array as Float32Array).set(this.pos.array);
    this.build(this.smooth ? curve(points) : points);
    if (first) (this.prev.array as Float32Array).set(this.pos.array);
    this.moved = !first;
    this.pos.needsUpdate = this.prev.needsUpdate = this.nor.needsUpdate = this.col.needsUpdate = true;
  }

  private build(p: ArrayLike<number>): void {
    const { look, r, step, sides, profile } = this;
    const w = sides + 1;
    const pos = this.pos.array as Float32Array;
    const nor = this.nor.array as Float32Array;
    const col = this.col.array as Float32Array;
    const m = p.length / 3;
    let total = 0;
    for (let i = 1; i < m; i++) total += Math.hypot(p[i * 3]! - p[i * 3 - 3]!, p[i * 3 + 1]! - p[i * 3 - 2]!, p[i * 3 + 2]! - p[i * 3 - 1]!);
    const used = Math.min(this.rings, Math.max(2, Math.ceil(total / step) + 1));
    ensure(used);

    // Evenly spaced centres with rotation-minimising frames.
    let seg = 1;
    let at = 0;
    let len = 0;
    const lo = _min.set(Infinity, Infinity, Infinity);
    const hi = _max.set(-Infinity, -Infinity, -Infinity);
    const next = (): void => {
      len = Math.hypot(p[seg * 3]! - p[seg * 3 - 3]!, p[seg * 3 + 1]! - p[seg * 3 - 2]!, p[seg * 3 + 2]! - p[seg * 3 - 1]!);
    };
    next();
    for (let i = 0; i < used; i++) {
      const s = Math.min(i * step, total);
      while (seg < m - 1 && s > at + len) {
        at += len;
        seg++;
        next();
      }
      const t = len > 1e-9 ? Math.min(1, (s - at) / len) : 0;
      for (let k = 0; k < 3; k++) C[i * 3 + k] = p[seg * 3 - 3 + k]! + (p[seg * 3 + k]! - p[seg * 3 - 3 + k]!) * t;
      _v.set(C[i * 3]!, C[i * 3 + 1]!, C[i * 3 + 2]!);
      lo.min(_v);
      hi.max(_v);
    }
    let px = 0;
    let py = 0;
    let pz = 0;
    for (let i = 0; i < used; i++) {
      const a = Math.max(0, i - 1) * 3;
      const b = Math.min(used - 1, i + 1) * 3;
      let tx = C[b]! - C[a]!;
      let ty = C[b + 1]! - C[a + 1]!;
      let tz = C[b + 2]! - C[a + 2]!;
      const l = Math.hypot(tx, ty, tz) || 1;
      tx /= l;
      ty /= l;
      tz /= l;
      if (i === 0) {
        if (Math.abs(tx) < 0.9) [px, py, pz] = [1, 0, 0];
        else [px, py, pz] = [0, 0, 1];
      }
      const d = px * tx + py * ty + pz * tz;
      px -= tx * d;
      py -= ty * d;
      pz -= tz * d;
      const q = Math.hypot(px, py, pz) || 1;
      px /= q;
      py /= q;
      pz /= q;
      const f = i * 9;
      F[f] = tx;
      F[f + 1] = ty;
      F[f + 2] = tz;
      F[f + 3] = px;
      F[f + 4] = py;
      F[f + 5] = pz;
      F[f + 6] = ty * pz - tz * py;
      F[f + 7] = tz * px - tx * pz;
      F[f + 8] = tx * py - ty * px;
    }

    const lobes = look.colors.length;
    for (let i = 0; i < used; i++) {
      const s = Math.min(i * step, total);
      const phi = (2 * Math.PI * s) / (look.pitch * r);
      const cs = Math.cos(phi);
      const sn = Math.sin(phi);
      const f = i * 9;
      const open = 1 + 0.35 * (this.fray[0] * Math.max(0, 1 - s / (r * 3)) + this.fray[1] * Math.max(0, 1 - (total - s) / (r * 3)));
      const coal = Math.max(soot(s, this.char[0]), soot(total - s, this.char[1]));
      for (let j = 0; j < w; j++) {
        const q = profile[j % sides]!;
        const x = (q.x * cs - q.y * sn) * open;
        const y = (q.x * sn + q.y * cs) * open;
        const nx = q.nx * cs - q.ny * sn;
        const ny = q.nx * sn + q.ny * cs;
        const o = (i * w + j) * 3;
        const c = look.colors[Math.floor((j % sides) / LOBE)]!;
        for (let k = 0; k < 3; k++) {
          pos[o + k] = C[i * 3 + k]! + F[f + 3 + k]! * x + F[f + 6 + k]! * y;
          nor[o + k] = F[f + 3 + k]! * nx + F[f + 6 + k]! * ny + F[f + k]! * q.nz;
          col[o + k] = c[k]! * (1 - coal) + 0.012 * coal;
        }
      }
    }

    // Caps
    const cap = this.rings * w;
    const ix = this.mesh.geometry.index!;
    const idx = ix.array as Uint32Array;
    const body = this.tubeIndex + (used - 1) * sides * 6;
    for (let e = 0; e < 2; e++) {
      const i = e === 0 ? 0 : used - 1;
      const o = (cap + e) * 3;
      for (let k = 0; k < 3; k++) {
        pos[o + k] = C[i * 3 + k]!;
        nor[o + k] = F[i * 9 + k]! * (e === 0 ? -1 : 1);
        col[o + k] = look.colors[0]![k]! * (this.char[e]! > 0 ? 0.04 : 0.8);
      }
    }
    this.fuzz(pos, nor, col, cap + 2, used, total, lobes);
    // Behind the used part of the tube stands the fan of the caps; the rest is simply not drawn.
    if (this.shown !== used) {
      this.restore(idx);
      let k = body;
      for (let e = 0; e < 2; e++) {
        const ring = (e === 0 ? 0 : used - 1) * w;
        for (let j = 0; j < sides; j++) {
          idx[k++] = cap + e;
          idx[k++] = ring + (e === 0 ? j + 1 : j);
          idx[k++] = ring + (e === 0 ? j : j + 1);
        }
      }
      this.shown = used;
      ix.needsUpdate = true;
      this.mesh.geometry.setDrawRange(0, body + sides * 6);
    }
    const bs = this.mesh.geometry.boundingSphere!;
    bs.center.addVectors(lo, hi).multiplyScalar(0.5);
    bs.radius = lo.distanceTo(hi) / 2 + r * 3;
  }

  private shown = -1;

  /** Puts back the tube triangles that the caps of the last shape had replaced. */
  private restore(idx: Uint32Array): void {
    if (this.shown < 0) return;
    const w = this.sides + 1;
    let k = this.tubeIndex + (this.shown - 1) * this.sides * 6;
    for (let i = this.shown - 1; i < Math.min(this.rings - 1, this.shown + 1); i++) {
      for (let j = 0; j < this.sides; j++) {
        const p = i * w + j;
        for (const v of [p, p + 1, p + w, p + 1, p + w + 1, p + w]) idx[k++] = v;
      }
    }
  }

  /** Stray fibres along the rope and the brushes at torn ends: thin bent triangles. */
  private fuzz(pos: Float32Array, nor: Float32Array, col: Float32Array, first: number, used: number, total: number, lobes: number): void {
    const { look, r, step } = this;
    const thin = Math.min(0.00016, r * 0.045);
    for (let q = 0; q < this.fibres; q++) {
      const o = (first + q * 5) * 3;
      const tuft = q < 2 * TUFT;
      const end = q < TUFT ? 0 : 1;
      let i: number;
      let size: number;
      let lean: number;
      if (tuft) {
        i = end === 0 ? 0 : used - 1;
        size = this.fray[end]! * r * (1.2 + 2.6 * rnd(q, 1) ** 1.5);
        lean = (end === 0 ? -1 : 1) * (1.3 + 2 * rnd(q, 2));
      } else {
        const s = ((q - 2 * TUFT + rnd(q, 3)) / look.fuzz);
        i = Math.round(s / step);
        size = s < total - r && i < used ? r * look.fibre * (0.35 + rnd(q, 1)) : 0;
        lean = (rnd(q, 2) * 2 - 1) * 1.6;
      }
      if (size === 0 || i >= used) {
        for (let k = 0; k < 15; k++) pos[o + k] = C[Math.min(i, used - 1) * 3 + (k % 3)]!;
        continue;
      }
      const wide = tuft ? thin * 1.8 : thin;
      const f = i * 9;
      const a = rnd(q, 4) * 2 * Math.PI;
      const base = tuft ? r * 0.8 * Math.sqrt(rnd(q, 5)) : r * 0.82;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const curl = (rnd(q, 6) - 0.5) * 1.6;
      const c = look.colors[q % lobes]!;
      const light = 1.05 + 0.5 * rnd(q, 7);
      const dark = tuft && this.char[end]! > 0 ? 0.05 : 1;
      for (let k = 0; k < 3; k++) {
        const out = F[f + 3 + k]! * ca + F[f + 6 + k]! * sa;
        const side = F[f + 6 + k]! * ca - F[f + 3 + k]! * sa;
        const root = C[i * 3 + k]! + out * base;
        const axis = F[f + k]!;
        const mid = root + (out * (tuft ? 0.18 : 0.42) + axis * lean * 0.34) * size;
        const tip = root + (out * (tuft ? 0.55 : 0.72) + axis * lean * 0.8 + side * curl) * size;
        pos[o + k] = root - side * wide;
        pos[o + 3 + k] = root + side * wide;
        pos[o + 6 + k] = mid - side * wide * 0.8;
        pos[o + 9 + k] = mid + side * wide * 0.8;
        pos[o + 12 + k] = tip;
        for (let v = 0; v < 5; v++) {
          nor[o + v * 3 + k] = out;
          col[o + v * 3 + k] = c[k]! * light * dark;
        }
      }
    }
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
  }
}

const soot = (s: number, l: number): number => (l <= 0 ? 0 : Math.min(1, Math.max(0, (l - s) / (l * 0.45))));

let C = new Float32Array(0);
let F = new Float32Array(0);
const _v = new THREE.Vector3();
const _min = new THREE.Vector3();
const _max = new THREE.Vector3();
function ensure(rings: number): void {
  if (C.length >= rings * 3) return;
  C = new Float32Array(rings * 3);
  F = new Float32Array(rings * 9);
}

let bent = new Float64Array(0);
/** Catmull-Rom curve through the points, 8 pieces per section. Lasts until the next call: every rope asks in every frame. */
function curve(p: ArrayLike<number>): ArrayLike<number> {
  const n = p.length / 3, last = (n - 1) * 3, size = last * 8 + 3;
  if (bent.length < size) bent = new Float64Array(size);
  let o = 0;
  for (let i = 0; i < last; i += 3) {
    for (let j = 0; j < 8; j++) {
      const t = j / 8;
      for (let k = 0; k < 3; k++) {
        const a = p[Math.max(0, i - 3) + k]!, b = p[i + k]!, c = p[i + 3 + k]!, d = p[Math.min(last, i + 6) + k]!;
        bent[o++] = 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
      }
    }
  }
  for (let k = 0; k < 3; k++) bent[o++] = p[last + k]!;
  return bent.length === size ? bent : bent.subarray(0, size);
}

// ------------------------------------------------------------------------------------------------------- material

const shared = new Map<RopeStyle, THREE.MeshStandardNodeMaterial>();

/** One material per style for the whole game: fine yarns as colour and relief, colours come from the vertices. */
function material(style: RopeStyle): THREE.MeshStandardNodeMaterial {
  let m = shared.get(style);
  if (m) return m;
  const look = LOOKS[style];
  const { color, normal } = yarn(style === 'hanf' ? 5 : 3, style === 'zwirn' ? 0.5 : 1);
  m = new THREE.MeshStandardNodeMaterial();
  m.name = `Seil ${style}`;
  m.roughness = look.rough;
  m.metalness = 0;
  m.side = THREE.DoubleSide;
  m.normalMap = normal;
  const n = m as N;
  n.colorNode = T.attribute('ropeColor', 'vec3').mul(T.texture(color, T.uv()).rgb);
  trackMotion(m);
  shared.set(style, m);
  return m;
}

/** Tileable yarn pattern: u once around the rope (three strands), v 8 radii along it. */
function yarn(perStrand: number, relief: number): { color: THREE.DataTexture; normal: THREE.DataTexture } {
  const W = 192;
  const H = 128;
  const h = new Float32Array(W * H);
  const tone = new Float32Array(W * H);
  const wave = (x: number): number => x - Math.floor(x);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const u = (x / W) * 3;
      const v = y / H;
      const s = wave(u);
      const k = s * perStrand + v * 3; // yarns run back against the twist of the strands
      const id = Math.floor(k) + Math.floor(u) * 17;
      const t = wave(k) * 2 - 1;
      const round = Math.sqrt(Math.max(0, 1 - t * t * 0.96));
      const hair = Math.sin((t * 4 + v * 14 + rnd(id % 3, 9)) * Math.PI * 2) * 0.5 + Math.sin((t * 9 - v * 22) * Math.PI * 2) * 0.35;
      const i = y * W + x;
      h[i] = round + hair * 0.16;
      const valley = Math.pow(Math.sin(Math.PI * s), 0.6);
      tone[i] = (0.5 + 0.5 * round) * (0.38 + 0.62 * valley) * (0.92 + 0.16 * hair) * (0.84 + 0.3 * rnd(id % 3, 2));
    }
  }
  const color = new Uint8Array(W * H * 4);
  const normal = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const dx = h[y * W + ((x + 1) % W)]! - h[y * W + ((x + W - 1) % W)]!;
      const dy = h[((y + 1) % H) * W + x]! - h[((y + H - 1) % H) * W + x]!;
      const nx = -dx * 3 * relief;
      const ny = -dy * 2 * relief;
      const l = Math.hypot(nx, ny, 1);
      normal.set([(nx / l) * 127 + 128, (ny / l) * 127 + 128, (1 / l) * 127 + 128, 255], i * 4);
      const c = Math.min(255, tone[i]! * 215);
      color.set([c, c, c, 255], i * 4);
    }
  }
  const tex = (data: Uint8Array): THREE.DataTexture => {
    const t = new THREE.DataTexture(data as Uint8Array<ArrayBuffer>, W, H);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
    t.needsUpdate = true;
    return t;
  };
  return { color: tex(color), normal: tex(normal) };
}

// ------------------------------------------------------------------------------------------------------------- knot

/**
 * Points for the start of a rope that is tied to an eye: a few turns around itself, down through the eye and up again.
 * Append the rest of the rope to the result; it has to leave in the direction `dir`.
 *   eye = centre of the hole, dir = unit vector of the rope leaving it, axis = unit vector through the hole (the loop lies
 *   in the plane of both), r = radius of the rope, rim = distance from the centre of the hole to the outside of the ring.
 */
export function noose(eye: Vec3, dir: Vec3, axis: Vec3, r: number, rim: number, turns = 3): number[] {
  const out: number[] = [];
  const side: Vec3 = [dir[1] * axis[2] - dir[2] * axis[1], dir[2] * axis[0] - dir[0] * axis[2], dir[0] * axis[1] - dir[1] * axis[0]];
  const add = (a: number, b: number, c: number): void => {
    for (let k = 0; k < 3; k++) out.push(eye[k]! + dir[k]! * a + axis[k]! * b + side[k]! * c);
  };
  const neck = rim + 3.2 * r;
  const n = Math.round(turns * 14);
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const a = -t * turns * 2 * Math.PI;
    add(neck + (1 - t) * turns * 2.05 * r, Math.cos(a) * 2 * r, Math.sin(a) * 2 * r);
  }
  // down on one side, through the eye, up on the other
  const w = 1.9 * r;
  for (let i = 1; i < 16; i++) {
    const a = (i / 16) * Math.PI;
    const up = (1 + Math.cos(2 * a)) / 2;
    add(neck * up * 0.94, w * 1.15 * Math.sin(2 * a) * (0.55 + 0.45 * up) + 0.6 * r * Math.cos(a) * up, 0);
  }
  add(neck, 0, 0);
  return out;
}
type Vec3 = readonly [number, number, number];

// ----------------------------------------------------------------------------------------------------- soft chain

export interface SoftRopeOptions {
  /** Height the rope comes to rest on, in the space of the points (usually its own radius). */
  floor?: number;
  /** 0 = limp thread, 1 = stiff cable. */
  stiffness?: number;
  /** Share of the speed lost per second in the air. */
  drag?: number;
  gravity?: number;
}

/**
 * Chain of points that falls, swings and lies down on the floor. Display only: it never touches the physics world, and it
 * runs on effect time in fixed steps, so that slow motion shows the same movement.
 */
export class SoftRope {
  readonly points: Float32Array;
  private old: Float32Array;
  private rest: number;
  private pins = new Map<number, [number, number, number]>();
  private left = 0;
  private quiet = 0;
  private o: Required<SoftRopeOptions>;

  /** Resamples the polyline into `count` points of equal distance. */
  constructor(polyline: ArrayLike<number>, o: SoftRopeOptions = {}, count = 24) {
    this.o = { floor: -Infinity, stiffness: 0.15, drag: 1.2, gravity: 9.81, ...o };
    const m = polyline.length / 3;
    const cum = [0];
    for (let i = 1; i < m; i++) {
      cum.push(cum[i - 1]! + Math.hypot(...[0, 1, 2].map((k) => polyline[i * 3 + k]! - polyline[i * 3 - 3 + k]!)));
    }
    const total = cum[m - 1]!;
    this.points = new Float32Array(count * 3);
    for (let i = 0, j = 1; i < count; i++) {
      const s = (total * i) / (count - 1);
      while (j < m - 1 && s > cum[j]!) j++;
      const t = Math.min(1, (s - cum[j - 1]!) / Math.max(1e-9, cum[j]! - cum[j - 1]!));
      for (let k = 0; k < 3; k++) this.points[i * 3 + k] = polyline[j * 3 - 3 + k]! + (polyline[j * 3 + k]! - polyline[j * 3 - 3 + k]!) * t;
    }
    this.old = this.points.slice();
    this.rest = total / (count - 1);
  }

  get count(): number {
    return this.points.length / 3;
  }

  /** Length between neighbouring points; change it to pay out or pull in rope. */
  set spacing(v: number) {
    this.rest = v;
    this.quiet = 0;
  }
  get spacing(): number {
    return this.rest;
  }

  /** Holds a point; call it every frame for a moving anchor. */
  pin(i: number, x: number, y: number, z: number): void {
    const p = this.pins.get(i);
    if (p && p[0] === x && p[1] === y && p[2] === z) return;
    this.pins.set(i, [x, y, z]);
    this.quiet = 0;
  }
  free(i: number): void {
    this.pins.delete(i);
    this.quiet = 0;
  }

  /** Gives every point a push (m/s); f(i) scales it. */
  push(x: number, y: number, z: number, f: (i: number) => number = () => 1): void {
    for (let i = 0; i < this.count; i++) {
      const k = f(i) * H;
      this.old[i * 3]! -= x * k;
      this.old[i * 3 + 1]! -= y * k;
      this.old[i * 3 + 2]! -= z * k;
    }
    this.quiet = 0;
  }

  step(dt: number): void {
    if (dt <= 0 || this.quiet > 60) return;
    this.left = Math.min(this.left + dt, 0.1);
    while (this.left >= H) {
      this.left -= H;
      this.tick();
    }
  }

  private tick(): void {
    const { points: p, old, o, rest } = this;
    const n = this.count;
    const keep = 1 - o.drag * H;
    let motion = 0;
    for (let i = 0; i < n; i++) {
      const j = i * 3;
      const lies = p[j + 1]! <= o.floor + 1e-5;
      for (let k = 0; k < 3; k++) {
        const v = (p[j + k]! - old[j + k]!) * (lies && k !== 1 ? 0.8 : keep);
        old[j + k] = p[j + k]!;
        p[j + k]! += v - (k === 1 ? o.gravity * H * H : 0);
        motion = Math.max(motion, Math.abs(v));
      }
    }
    for (let it = 0; it < 14; it++) {
      if (o.stiffness > 0) {
        for (let i = 0; i < n - 2; i++) pull(p, i, i + 2, rest * 2, o.stiffness * 0.5, true);
      }
      for (let i = 0; i < n - 1; i++) pull(p, i, i + 1, rest, 1, false);
      for (const [i, q] of this.pins) p.set(q, i * 3);
      for (let i = 0; i < n; i++) if (p[i * 3 + 1]! < o.floor) p[i * 3 + 1] = o.floor;
    }
    this.quiet = motion < 2e-6 ? this.quiet + 1 : 0;
  }
}

const H = 1 / 240;

function pull(p: Float32Array, a: number, b: number, rest: number, k: number, onlyPush: boolean): void {
  const i = a * 3;
  const j = b * 3;
  const x = p[j]! - p[i]!;
  const y = p[j + 1]! - p[i + 1]!;
  const z = p[j + 2]! - p[i + 2]!;
  const l = Math.hypot(x, y, z) || 1e-9;
  if (onlyPush && l > rest) return;
  const f = ((l - rest) / l) * 0.5 * k;
  p[i]! += x * f;
  p[i + 1]! += y * f;
  p[i + 2]! += z * f;
  p[j]! -= x * f;
  p[j + 1]! -= y * f;
  p[j + 2]! -= z * f;
}
