import * as THREE from 'three/webgpu';
import { qRot, sq, TABLE } from '../sim/index.ts';
import type { PartInstance, Quat, SimEvent, SimWorld, V3 } from '../sim/index.ts';
import { forget } from './engine-device.ts';
import { T } from './engine-tsl.ts';
import type { N } from './engine-tsl.ts';
import { lookUp, perMaterial } from './engine-common.ts';
import { channelOf, clothColor, lightOf } from './kanalfarben.ts';
import type { ChannelColor } from './kanalfarben.ts';
import { BEFORE, sphereOf, trackMotion } from './moving.ts';

/**
 * Braided cloth cables between all parts of a circuit: flat on the table, around whatever stands there, plugs at both
 * ends. When a circuit switches, a pulse of light runs from the source through the cables. Pure decoration: balls roll
 * over them.
 *
 * The engine calls `update()` every frame; a new layout is recognised by the new world. While a part is dragged there is none,
 * and its cables only follow it.
 */

const R = 0.0022;
/** Circumference that the weave is made for; v of the cloth UVs runs once through it. */
const AROUND = 2 * Math.PI * R;

// ------------------------------------------------------------------------------------------------------- material

interface Weave { height: N; tracer: N }
const TRACER = T.vec3(0.6, 0.47, 0.29);

/** Eight strands per direction, over one, under one. u = metres along the cable, v = metres around it. */
function weave(uv: N): Weave {
  const a = uv.x.div(0.0031);
  const b = uv.y.div(AROUND).mul(4);
  const p = a.add(b);
  const q = a.sub(b);
  const over = p.floor().add(q.floor()).mod(2);
  const round = (x: N): N => x.fract().sub(0.5).mul(2).pow(2).oneMinus();
  const along = (x: N): N => x.fract().sub(0.5).mul(2).pow(2).mul(0.35).oneMinus();
  const h = T.mix(round(q).mul(along(p)), round(p).mul(along(q)), over);
  // Far away the strands are smaller than a pixel: fade to their mean instead of flickering.
  const sharp = T.fwidth(p).add(T.fwidth(q)).smoothstep(1.3, 0.35);
  const fleck = q.floor().mod(4).lessThan(0.5).and(over.lessThan(0.5)).select(1, 0);
  return { height: T.mix(T.float(0.62), h, sharp), tracer: T.mix(T.float(0.125), fleck, sharp) };
}

/** Bump from a procedural height in metres. */
function bumped(height: N): N {
  const n = T.normalView;
  const [dx, dy] = [T.dFdx(T.positionView), T.dFdy(T.positionView)];
  const r1 = dy.cross(n);
  const r2 = n.cross(dx);
  const det = dx.dot(r1);
  const grad = r1.mul(T.dFdx(height)).add(r2.mul(T.dFdy(height))).mul(det.sign());
  return n.mul(det.abs()).sub(grad).normalize();
}

// Made once and shared by all cables, so that they share their shader too; what differs is looked up in the material.
const PAINT_OF = lookUp('_paint', 'color');
let clothNodes: { colorNode: N; normalNode: N } | null = null;
let cableNodes: { colorNode: N; roughnessNode: N; metalnessNode: N; normalNode: N; emissiveNode: N } | null = null;

function makeClothNodes(): NonNullable<typeof clothNodes> {
  const { height, tracer } = weave(T.uv());
  return { colorNode: T.mix(PAINT_OF, TRACER, tracer.mul(0.55)).mul(height.mul(0.75).add(0.3)), normalNode: bumped(height.mul(0.00035)) };
}

function makeCableNodes(): NonNullable<typeof cableNodes> {
  const uv = T.uv();
  const kind = T.attribute('art', 'float');
  const cloth = kind.lessThan(0.5);
  const isBrass = kind.greaterThan(1.5);
  const { height, tracer } = weave(uv);
  const color = T.mix(PAINT_OF, TRACER, tracer.mul(0.55)).mul(height.mul(0.75).add(0.3));
  const s = lookUp('_start', 'float').add(uv.x.mul(lookUp('_dir', 'float')));
  const d = lookUp('_front', 'float').sub(s);
  const pulse = d.div(PULSE.tail).negate().exp().mul(d.smoothstep(-PULSE.head, 0)).mul(lookUp('_power', 'float'));
  const light = pulse.mul(9).mul(height.mul(0.7).add(0.3)).add(tracer.mul(lookUp('_live', 'float')).mul(0.35));
  return {
    colorNode: cloth.select(color, isBrass.select(T.vec3(0.8, 0.55, 0.22), T.vec3(0.03, 0.014, 0.009))),
    roughnessNode: cloth.select(0.86, isBrass.select(0.24, 0.3)),
    metalnessNode: isBrass.select(1, 0),
    normalNode: cloth.select(bumped(height.mul(0.00035)), T.normalView),
    emissiveNode: cloth.select(lookUp('_light', 'color').mul(light), T.vec3(0)),
  };
}

/** Braided cotton in the colour of a circuit with an ecru tracer thread. `paint` is for `clothColor` to change. */
export function clothMaterial(c: ChannelColor): { material: THREE.MeshPhysicalNodeMaterial; paint: THREE.Color } {
  const m = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.86, metalness: 0 });
  m.name = 'Stoffkabel';
  const paint = perMaterial(m, '_paint', clothColor(new THREE.Color(), c, 0)).value;
  clothNodes ??= makeClothNodes();
  Object.assign(m, clothNodes);
  m.sheen = 0.5;
  m.sheenRoughness = 0.55;
  m.sheenColor.set(c.paint).lerp(new THREE.Color(1, 1, 1), 0.4);
  return { material: m, paint };
}

// -------------------------------------------------------------------------------------------------------- sockets

type V = THREE.Vector3;
type Vec = readonly [number, number, number];

/**
 * Tips of the cable glands in the models: position and outward direction in part coordinates. Parts that run without a
 * signal (`dauer`) need no cable.
 */
const SOCKETS: Record<string, (Vec | number)[]> = {
  schalter: [[0.036, 0.014, -0.037], [0, 0, -1]],
  druckplatte: [[0, 0.0028, -0.0805], [0, 0, -1]],
  ventilator: [[-0.074, 0.0085, 0], [-1, 0, 0]],
  magnet: [[0, 0.011, -0.2555], [0, 0, -1]],
  foerderband: [[-0.15, 0.0125, -0.071], [0, 0, -1]],
  toaster: [[0.08, 0.012, -0.0855], [0, 0, -1]],
  wecker: [[-0.02, 0.011, -0.0275], [0, 0, -1]],
  'wecker aus': [[0.02, 0.011, -0.0275], [0, 0, -1]],
  lampe: [[0, 0.01, -0.065], [0, 0, -1]],
  laser: [[-0.0945, 0.0095, 0], [-1, 0, 0]],
  fotozelle: [[0.0322, 0.03, 0], [1, 0, 0]],
  hoerrohr: [[0.0535, 0.02, 0], [1, 0, 0]],
  paternoster: [[0.03, 0.011, -0.1535], [0, 0, -1]],
  'relais a': [[-0.0525, 0.02, -0.019], [-1, 0, 0]],
  'relais b': [[-0.0525, 0.02, 0.019], [-1, 0, 0]],
  'relais aus': [[0.0525, 0.02, 0], [1, 0, 0]],
  drehspiegel: [[-0.1055, 0.0092, 0], [-1, 0, 0]],
  roboter: [[0, 0.0905, -0.0455], [0, 0, -1]],
  grammophon: [[0.09, 0.04, -0.1465], [0, 0, -1]],
  klappbruecke: [[-0.1175, 0.0325, -0.0701], [0, 0, -1]],
  kuckucksuhr: [[-0.0736, 0.023, 0], [-1, 0, 0]],
};

/** `pos` and `rot`: where the part stood when the cable was laid. */
interface Terminal { id: string; part: string; at: V; dir: V; pos: V3; rot: Quat }

function terminals(world: SimWorld): Map<string, Terminal[]> {
  const out = new Map<string, Terminal[]>();
  const add = (p: PartInstance, port: string, channel: unknown): void => {
    const s = SOCKETS[port] as [Vec, Vec] | undefined;
    if (!s || typeof channel !== 'string') return;
    const v = (a: Vec): V => {
      const r = qRot(p.rot, { x: a[0], y: a[1], z: a[2] });
      return new THREE.Vector3(r.x, r.y, r.z);
    };
    const at = v(s[0]).add(p.pos as V);
    if (!out.has(channel)) out.set(channel, []);
    out.get(channel)!.push({ id: `${p.id}|${port}`, part: p.id, at, dir: v(s[1]), pos: p.pos, rot: p.rot });
  };
  for (const p of world.parts.values()) {
    if (p.params['dauer'] === true) continue;
    add(p, p.def.id, p.params['channel']);
    if (p.def.id === 'relais') {
      add(p, 'relais a', p.params['a']);
      if (p.params['art'] === 'und') add(p, 'relais b', p.params['b']);
    }
    add(p, `${p.def.id} aus`, p.params['ausgang']);
  }
  return out;
}

// -------------------------------------------------------------------------------------------------------- routing

const CELL = 0.025;
const [HX, HZ] = [TABLE.hx - 0.03, TABLE.hz - 0.03];
const NX = Math.floor((2 * HX) / CELL) + 1;
const NZ = Math.floor((2 * HZ) / CELL) + 1;
/** Free space kept around parts. */
const MARGIN = 0.02;
const MOVES = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1], [2, 1], [2, -1], [-2, 1], [-2, -1], [1, 2], [1, -2], [-1, 2], [-1, -2]] as const;

/** Footprint of a box that stands on the table or on another part. */
interface Block { cx: number; cz: number; ux: number; uz: number; hx: number; hz: number; top: number }

/** Signed distance to a footprint, and the way out. */
function outside(b: Block, x: number, z: number): { d: number; nx: number; nz: number } {
  const [dx, dz] = [x - b.cx, z - b.cz];
  const [u, v] = [dx * b.ux + dz * b.uz, dz * b.ux - dx * b.uz];
  const [a, c] = [Math.abs(u) - b.hx, Math.abs(v) - b.hz];
  let [nu, nv, d] = [0, 0, 0];
  if (a > 0 && c > 0) {
    d = Math.hypot(a, c);
    [nu, nv] = [a / d, c / d];
  } else if (a > c) [nu, d] = [1, a];
  else [nv, d] = [1, c];
  nu *= Math.sign(u) || 1;
  nv *= Math.sign(v) || 1;
  return { d, nx: nu * b.ux - nv * b.uz, nz: nu * b.uz + nv * b.ux };
}

/** What covers the table, as footprints and as a grid of heights, and how much other cables already use a spot. */
class Field {
  readonly height = new Float32Array(NX * NZ);
  readonly used = new Float32Array(NX * NZ);
  readonly blocks: Block[] = [];

  constructor(world: SimWorld) {
    for (const p of [...world.parts.values()].sort((a, b) => a.pos.y - b.pos.y)) {
      const u = qRot(p.rot, { x: 1, y: 0, z: 0 });
      for (const b of p.def.bounds(p.params)) {
        const c = qRot(p.rot, { x: b.c[0], y: b.c[1], z: b.c[2] });
        const [bottom, top] = [p.pos.y + b.c[1] - b.h[1], p.pos.y + b.c[1] + b.h[1]];
        const block: Block = { cx: p.pos.x + c.x, cz: p.pos.z + c.z, ux: u.x, uz: u.z, hx: b.h[0], hz: b.h[2], top };
        // Floating parts let cables pass below them.
        if (bottom >= this.at(block.cx, block.cz) + 0.03) continue;
        this.blocks.push(block);
        this.each(block.cx, block.cz, Math.hypot(b.h[0], b.h[2]) + MARGIN, (i, px, pz) => {
          if (outside(block, px, pz).d < MARGIN) this.height[i] = Math.max(this.height[i]!, top);
        });
      }
    }
  }

  private each(cx: number, cz: number, r: number, fn: (i: number, x: number, z: number) => void): void {
    for (let j = Math.max(0, Math.ceil((cz - r + HZ) / CELL)); j <= Math.min(NZ - 1, Math.floor((cz + r + HZ) / CELL)); j++) {
      for (let i = Math.max(0, Math.ceil((cx - r + HX) / CELL)); i <= Math.min(NX - 1, Math.floor((cx + r + HX) / CELL)); i++) {
        fn(j * NX + i, i * CELL - HX, j * CELL - HZ);
      }
    }
  }

  index(x: number, z: number): number {
    const i = Math.min(NX - 1, Math.max(0, Math.round((x + HX) / CELL)));
    return Math.min(NZ - 1, Math.max(0, Math.round((z + HZ) / CELL))) * NX + i;
  }

  at(x: number, z: number): number {
    return this.height[this.index(x, z)]!;
  }

  occupy(path: V[]): void {
    for (const p of path) this.each(p.x, p.z, 0.03, (i) => (this.used[i] = Math.min(2, this.used[i]! + 0.25)));
  }

  /** A* over the table. Climbing costs six times its height, running along another cable twice the way. */
  path(from: V, to: V): THREE.Vector2[] {
    const [start, goal] = [this.index(from.x, from.z), this.index(to.x, to.z)];
    // Double precision: rounded costs would look cheaper again and again, and the search would never settle.
    const cost = new Float64Array(NX * NZ).fill(Infinity);
    const done = new Uint8Array(NX * NZ);
    const prev = new Int32Array(NX * NZ).fill(-1);
    const heap: [number, number][] = [[0, start]];
    const [gx, gz] = [goal % NX, Math.floor(goal / NX)];
    cost[start] = 0;
    while (heap.length) {
      const [, k] = pop(heap);
      if (k === goal) break;
      if (done[k]) continue;
      done[k] = 1;
      const [x, z] = [k % NX, Math.floor(k / NX)];
      for (const [mx, mz] of MOVES) {
        const [nx, nz] = [x + mx, z + mz];
        if (nx < 0 || nz < 0 || nx >= NX || nz >= NZ) continue;
        const n = nz * NX + nx;
        const climb = Math.abs(this.height[n]! - this.height[k]!);
        const c = cost[k]! + Math.hypot(mx, mz) * CELL * (1 + this.used[n]!) + climb * 6 + (this.height[n]! > 0.004 ? 0.02 : 0);
        if (c >= cost[n]! - 1e-9) continue;
        cost[n] = c;
        prev[n] = k;
        push(heap, [c + Math.hypot(nx - gx, nz - gz) * CELL, n]);
      }
    }
    const out: THREE.Vector2[] = [];
    for (let k = goal; k >= 0; k = prev[k]!) out.push(new THREE.Vector2((k % NX) * CELL - HX, Math.floor(k / NX) * CELL - HZ));
    return out.reverse();
  }

  /** Is the straight line between two points as low as its ends? */
  clear(a: THREE.Vector2, b: THREE.Vector2): boolean {
    const n = Math.ceil(a.distanceTo(b) / (CELL * 0.5));
    const low = Math.min(this.at(a.x, a.y), this.at(b.x, b.y)) + 0.004;
    for (let i = 1; i < n; i++) {
      const k = this.index(a.x + ((b.x - a.x) * i) / n, a.y + ((b.y - a.y) * i) / n);
      if (this.height[k]! > low || this.used[k]! > 0.2) return false;
    }
    return true;
  }
}

function push(h: [number, number][], e: [number, number]): void {
  let i = h.push(e) - 1;
  while (i > 0) {
    const p = (i - 1) >> 1;
    if (h[p]![0] <= e[0]) break;
    h[i] = h[p]!;
    i = p;
  }
  h[i] = e;
}

function pop(h: [number, number][]): [number, number] {
  const top = h[0]!;
  const e = h.pop()!;
  if (!h.length) return top;
  let i = 0;
  for (;;) {
    let c = 2 * i + 1;
    if (c >= h.length) break;
    if (c + 1 < h.length && h[c + 1]![0] < h[c]![0]) c++;
    if (h[c]![0] >= e[0]) break;
    h[i] = h[c]!;
    i = c;
  }
  h[i] = e;
  return top;
}

const STEP = 0.012;
/** Length of a plug from the socket to where the bare cable starts. */
const PLUG = 0.021;

/** Free space between a cable and the parts it runs around. */
const CLEAR = 0.011;

/** Centre line from plug to plug, evenly spaced. `seed` makes the slack of every cable different, but stable. */
function route(a: Terminal, b: Terminal, field: Field, seed: number, fan: [number, number]): V[] {
  const turned = (t: Terminal, angle: number): V => t.dir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), angle);
  const [da, db] = [turned(a, fan[0]), turned(b, fan[1])];
  const [a0, b0] = [a.at.clone().addScaledVector(a.dir, PLUG - 0.003), b.at.clone().addScaledVector(b.dir, PLUG - 0.003)];
  const [a1, b1] = [a0.clone().addScaledVector(da, 0.03), b0.clone().addScaledVector(db, 0.03)];
  const cells = field.path(a1, b1);
  // Pull tight: skip corners that are not needed.
  const flat = [new THREE.Vector2(a1.x, a1.z)];
  for (let i = 0; i < cells.length - 1;) {
    let j = cells.length - 1;
    while (j > i + 1 && !field.clear(cells[i]!, cells[j]!)) j--;
    if (j < cells.length - 1) flat.push(cells[j]!);
    i = j;
  }
  flat.push(new THREE.Vector2(b1.x, b1.z));
  const line = resample([new THREE.Vector2(a0.x, a0.z), ...flat, new THREE.Vector2(b0.x, b0.z)], STEP);
  const n = line.length;
  // The cable climbs over blocks that the path has to cross and is pushed out of all others.
  const over = field.blocks.filter((k) => cells.some((c) => outside(k, c.x, c.y).d < 0));
  const around = field.blocks.filter((k) => !over.includes(k));
  // Asked for every point seventy times, and most blocks are far away: each point keeps those around it until it has moved on.
  const [ROAM, reach] = [0.03, around.map((k) => Math.hypot(k.hx, k.hz) + CLEAR)];
  const known = new Map<THREE.Vector2, { x: number; y: number; near: Block[] }>();
  const push = (p: THREE.Vector2): void => {
    let q = known.get(p);
    if (!q || sq(p.x - q.x) + sq(p.y - q.y) > ROAM * ROAM) {
      q = { x: p.x, y: p.y, near: around.filter((k, i) => sq(p.x - k.cx) + sq(p.y - k.cz) < sq(reach[i]! + 2 * ROAM)) };
      known.set(p, q);
    }
    for (const k of q.near) {
      const { d, nx, nz } = outside(k, p.x, p.y);
      if (d < CLEAR) p.set(p.x + nx * (CLEAR - d), p.y + nz * (CLEAR - d));
    }
  };
  /** Bending stiffness: `bend` 0 pulls straight, 1 keeps wide bows. The first and last centimetres follow the plugs. */
  const relax = (rounds: number, bend: number): void => {
    for (let k = 0; k < rounds; k++) {
      for (let i = 3; i < n - 3; i++) {
        const p = line[i]!;
        const m = line[i - 1]!.clone().add(line[i + 1]!).multiplyScalar(0.5);
        const wide = line[i - 2]!.clone().add(line[i + 2]!).multiplyScalar(-1 / 6).addScaledVector(m, 4 / 3);
        p.lerp(m.lerp(wide, bend), 0.6);
        push(p);
      }
    }
  };
  relax(30, 0.4);
  // Slack: a cable never lies dead straight.
  const total = n * STEP;
  const wave = Math.max(1, Math.round(total / 0.33));
  const amp = Math.min(0.02, total * 0.045);
  const side = line.map((_, i) => line[Math.min(i + 1, n - 1)]!.clone().sub(line[Math.max(i - 1, 0)]!).normalize());
  for (let i = 3; i < n - 3; i++) {
    const t = i / (n - 1);
    const s = amp * Math.sin(Math.PI * t) ** 0.7 * (Math.sin(Math.PI * wave * t + seed) + 0.45 * Math.sin(2.6 * Math.PI * wave * t + seed * 2.3));
    line[i]!.set(line[i]!.x - side[i]!.y * s, line[i]!.y + side[i]!.x * s);
  }
  relax(40, 1);
  const top = resample(line, STEP);
  // Heights: on the table and on what the path crosses; from edges and sockets it falls in a parabola.
  const len = top.length;
  const floor = top.map((p) => over.reduce((h, k) => (outside(k, p.x, p.y).d < R + 0.001 ? Math.max(h, k.top) : h), 0) + R);
  const fall = (d: number): number => 16 * Math.max(0, d) ** 2;
  const y = floor.map((h, i) => {
    let v = Math.max(h, a0.y - fall(i * STEP - 0.004), b0.y - fall((len - 1 - i) * STEP - 0.004));
    for (let j = Math.max(0, i - 14); j < Math.min(len, i + 15); j++) v = Math.max(v, floor[j]! - fall(Math.abs(i - j) * STEP));
    return v;
  });
  for (let k = 0; k < 8; k++) for (let i = 1; i < len - 1; i++) y[i] = Math.max(floor[i]!, (y[i - 1]! + 2 * y[i]! + y[i + 1]!) / 4);
  const curve = new THREE.CatmullRomCurve3(top.map((p, i) => new THREE.Vector3(p.x, y[i]!, p.y)), false, 'centripetal');
  return curve.getPoints((len - 1) * 3);
}

function resample(line: THREE.Vector2[], step: number): THREE.Vector2[] {
  const len = [0];
  for (let i = 1; i < line.length; i++) len.push(len[i - 1]! + line[i]!.distanceTo(line[i - 1]!));
  const total = len.at(-1)!;
  const n = Math.max(8, Math.round(total / step));
  const out: THREE.Vector2[] = [];
  for (let i = 0, k = 0; i <= n; i++) {
    const s = (total * i) / n;
    while (k < line.length - 2 && len[k + 1]! < s) k++;
    const t = len[k + 1]! > len[k]! ? (s - len[k]!) / (len[k + 1]! - len[k]!) : 0;
    out.push(line[k]!.clone().lerp(line[k + 1]!, Math.min(1, t)));
  }
  return out;
}

// ------------------------------------------------------------------------------------------------------- geometry

const SIDES = 10;
/** Radius and distance from the socket: brass ferrule, bakelite grip with two grooves, rubber tail. */
const PLUG_PROFILE: [number, number, number][] = [
  [0, 0, 2], [0.0058, 0, 2], [0.0062, 0.0004, 2], [0.0062, 0.0026, 2], [0.0056, 0.003, 2],
  [0.0056, 0.003, 1], [0.0056, 0.0058, 1], [0.0049, 0.0062, 1], [0.0049, 0.0068, 1], [0.0056, 0.0072, 1], [0.0056, 0.0088, 1],
  [0.0049, 0.0092, 1], [0.0049, 0.0098, 1], [0.0055, 0.0102, 1], [0.0052, 0.0138, 1], [0.0038, 0.0152, 1], [0.003, 0.021, 1], [0.0023, 0.0212, 1],
];
const PLUG_SIDES = 20;

/** Cloth tube and two plugs in one mesh. Attribute `art`: 0 cloth, 1 bakelite, 2 brass; uv.x = metres along the cable. */
function cableGeometry(line: V[], ends: [Terminal, Terminal]): { geometry: THREE.BufferGeometry; length: number } {
  const curve = line;
  const n = curve.length;
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const art: number[] = [];
  const idx: number[] = [];
  const t = new THREE.Vector3();
  const u = new THREE.Vector3(0, 1, 0);
  const v = new THREE.Vector3();
  const w = new THREE.Vector3();
  let s = 0;
  for (let i = 0; i < n; i++) {
    t.subVectors(curve[Math.min(i + 1, n - 1)]!, curve[Math.max(i - 1, 0)]!).normalize();
    if (i > 0) s += curve[i]!.distanceTo(curve[i - 1]!);
    v.crossVectors(t, u).normalize();
    u.crossVectors(v, t).normalize();
    for (let k = 0; k <= SIDES; k++) {
      const a = (2 * Math.PI * k) / SIDES;
      w.copy(u).multiplyScalar(Math.cos(a)).addScaledVector(v, Math.sin(a));
      pos.push(curve[i]!.x + R * w.x, curve[i]!.y + R * w.y, curve[i]!.z + R * w.z);
      nor.push(w.x, w.y, w.z);
      uv.push(s, (k / SIDES) * AROUND);
      art.push(0);
      if (i === 0 || k === SIDES) continue;
      const [p, q] = [(i - 1) * (SIDES + 1) + k, i * (SIDES + 1) + k];
      idx.push(p, p + 1, q, q, p + 1, q + 1);
    }
  }
  ends.forEach((e, side) => {
    const base = pos.length / 3;
    const y = Math.abs(e.dir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const x = new THREE.Vector3().crossVectors(y, e.dir).normalize();
    y.crossVectors(e.dir, x);
    PLUG_PROFILE.forEach(([r, h, kind], j) => {
      const [r0, h0] = PLUG_PROFILE[Math.max(0, j - 1)]!;
      const [r1, h1] = PLUG_PROFILE[Math.min(PLUG_PROFILE.length - 1, j + 1)]!;
      const slope = Math.atan2(-(r1 - r0), h1 - h0);
      for (let k = 0; k <= PLUG_SIDES; k++) {
        const a = (2 * Math.PI * k) / PLUG_SIDES;
        w.copy(x).multiplyScalar(Math.cos(a)).addScaledVector(y, Math.sin(a));
        pos.push(e.at.x + e.dir.x * h + w.x * r, e.at.y + e.dir.y * h + w.y * r, e.at.z + e.dir.z * h + w.z * r);
        w.multiplyScalar(Math.cos(slope)).addScaledVector(e.dir, Math.sin(slope));
        nor.push(w.x, w.y, w.z);
        uv.push(side ? s : 0, 0);
        art.push(kind);
        if (j === 0 || k === PLUG_SIDES) continue;
        const [p, q] = [base + (j - 1) * (PLUG_SIDES + 1) + k, base + j * (PLUG_SIDES + 1) + k];
        idx.push(p, p + 1, q, q, p + 1, q + 1);
      }
    });
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute(BEFORE, new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('art', new THREE.Float32BufferAttribute(art, 1));
  geometry.setIndex(idx);
  return { geometry, length: s };
}

// --------------------------------------------------------------------------------------------------------- cables

/** Metres per second, and how far the light reaches ahead of and behind its front. */
const PULSE = { speed: 3.2, head: 0.012, tail: 0.05 };
/** Glow of the tracer thread in a live cable, and how strong the pulse is when the current comes and goes. */
const THREAD = 3;
const POWER = { on: 0.3, off: 0.08 };

const STILL = new THREE.Matrix4();
/** The way of a part since its cable was laid. */
function moved({ pos, rot }: Terminal, now: PartInstance): THREE.Matrix4 {
  const pose = (p: V3, r: Quat): THREE.Matrix4 => new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion(r.x, r.y, r.z, r.w)).setPosition(p.x, p.y, p.z);
  return pose(now.pos, now.rot).multiply(pose(pos, rot).invert());
}

class Cable {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalNodeMaterial>;
  ends!: [Terminal, Terminal];
  length = 0;
  channel = '';
  /** Way of the pulse when it enters this cable, and at which end. */
  private readonly material = new THREE.MeshPhysicalNodeMaterial();
  private start = perMaterial(this.material, '_start', 0);
  private dir = perMaterial(this.material, '_dir', 1);
  private front = perMaterial(this.material, '_front', -1);
  private power = perMaterial(this.material, '_power', 0);
  private live = perMaterial(this.material, '_live', 0);
  private paint = perMaterial(this.material, '_paint', new THREE.Color());
  private light = perMaterial(this.material, '_light', new THREE.Color());
  private way = -1;
  private level = 0;
  /** The vertices as they were laid, once an end has been pulled away. */
  private laid: Float32Array | null = null;
  private pulled = '';
  /** Its last picture showed it somewhere else. */
  private moving = false;

  constructor() {
    const m = this.material;
    m.name = 'Kabel';
    cableNodes ??= makeCableNodes();
    Object.assign(m, cableNodes);
    trackMotion(m);
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), m);
    this.mesh.name = 'Kabel';
    this.mesh.castShadow = this.mesh.receiveShadow = true;
  }

  set(channel: string, ends: [Terminal, Terminal], line: V[]): void {
    const c = channelOf(channel);
    if (channel !== this.channel) this.level = 0;
    this.channel = channel;
    this.ends = ends;
    this.light.value.copy(lightOf(c));
    this.shine();
    this.mesh.geometry.dispose();
    const { geometry, length } = cableGeometry(line, ends);
    this.mesh.geometry = geometry;
    this.laid = null;
    this.pulled = '';
    this.moving = false;
    this.length = length;
    this.mesh.visible = true;
    this.way = -1;
    this.power.value = 0;
  }

  /**
   * A part in the hand takes its plug along, and the cable gives way over its whole length, whatever lies there. It is laid
   * anew as soon as the part has found a place and the world is built for it.
   */
  follow(world: SimWorld): void {
    if (!world.displaced.size && !this.laid) return;
    const by = this.ends.map((t) => (world.displaced.has(t.part) ? moved(t, world.part(t.part)) : STILL)), home = by.every((m) => m === STILL);
    const key = home ? '' : by.map((m) => m.elements.join()).join(), g = this.mesh.geometry;
    const pos = g.getAttribute('position'), before = g.getAttribute(BEFORE), uv = g.getAttribute('uv'), to = pos.array as Float32Array;
    if (key !== this.pulled || this.moving) {
      (before.array as Float32Array).set(to);
      before.needsUpdate = true;
    }
    this.moving = key !== this.pulled;
    if (!this.moving) return;
    this.pulled = key;
    const from = this.laid ??= to.slice();
    const p = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      p.fromArray(from, 3 * i);
      const t = uv.getX(i) / this.length;
      a.copy(p).applyMatrix4(by[0]!);
      b.copy(p).applyMatrix4(by[1]!);
      a.lerp(b, t * t * (3 - 2 * t)).toArray(to, 3 * i);
    }
    pos.needsUpdate = true;
    sphereOf(to, g.boundingSphere ??= new THREE.Sphere());
  }

  /** `start` = metres from the source to the end where the pulse comes in. */
  pulse(start: number, fromFirst: boolean, on: boolean): void {
    this.start.value = fromFirst ? start : start + this.length;
    this.dir.value = fromFirst ? 1 : -1;
    this.way = 0;
    this.power.value = on ? POWER.on : POWER.off;
  }

  update(live: boolean, dt: number): void {
    this.level += ((live ? 1 : 0) - this.level) * (1 - Math.exp(-dt * 12));
    this.shine();
    if (this.way < 0) return;
    this.way += dt * PULSE.speed;
    this.front.value = this.way;
    const far = Math.max(this.start.value, this.start.value + this.dir.value * this.length);
    if (this.way > far + 6 * PULSE.tail) {
      this.way = -1;
      this.power.value = 0;
    }
  }

  private shine(): void {
    this.live.value = THREAD * this.level;
    clothColor(this.paint.value, channelOf(this.channel), this.level);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.removeFromParent();
  }
}

export class Cables {
  readonly group = new THREE.Group();
  private pool: Cable[] = [];
  private active = 0;
  private world: SimWorld | null = null;
  private layout = '';

  constructor() {
    this.group.name = 'Kabel';
  }

  /** A cable that nobody ever sees, so that the shader is there before the first one is laid. Hand it back to drop(). */
  sample(): THREE.Mesh {
    const { mesh } = new Cable();
    for (const [name, size] of [['position', 3], [BEFORE, 3], ['normal', 3], ['uv', 2], ['art', 1]] as const) {
      mesh.geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(3 * size), size));
    }
    mesh.geometry.setIndex([0, 1, 2]);
    mesh.visible = false;
    this.group.add(mesh);
    return mesh;
  }

  drop(sample: THREE.Mesh): void {
    sample.removeFromParent();
    forget(sample);
    sample.geometry.dispose();
    (sample.material as THREE.Material).dispose();
  }

  /** Call once per frame with the current world and effect time. */
  update(world: SimWorld | null, dt: number): void {
    if (world !== this.world) {
      this.world = world;
      const key = world ? JSON.stringify([...world.parts.values()].map((p) => [p.id, p.def.id, p.pos, p.rot.y, p.params])) : '';
      if (key !== this.layout) this.build(world);
      this.layout = key;
    }
    if (!world) return;
    for (const c of this.pool.slice(0, this.active)) {
      c.update(world.isOn(c.channel), dt);
      c.follow(world);
    }
  }

  private build(world: SimWorld | null): void {
    this.active = 0;
    if (world) {
      const field = new Field(world);
      for (const [channel, list] of [...terminals(world)].sort((a, b) => (a[0] < b[0] ? -1 : 1))) this.connect(channel, list, field);
    }
    for (const c of this.pool.slice(this.active)) c.mesh.visible = false;
  }

  /** Shortest tree over all sockets of a circuit. */
  private connect(channel: string, list: Terminal[], field: Field): void {
    const done = list.slice(0, 1);
    const todo = list.slice(1);
    const links: [Terminal, Terminal][] = [];
    while (todo.length) {
      let best: [number, Terminal, number] = [Infinity, done[0]!, 0];
      for (const a of done) todo.forEach((b, i) => {
        const d = a.at.distanceTo(b.at);
        if (d < best[0]) best = [d, a, i];
      });
      const [b] = todo.splice(best[2], 1) as [Terminal];
      links.push([best[1], b]);
      done.push(b);
    }
    const degree = new Map<string, number>();
    const fan = (t: Terminal, other: Terminal): number => {
      const total = links.filter((l) => l.includes(t)).length;
      const k = degree.get(t.id) ?? 0;
      degree.set(t.id, k + 1);
      if (total < 2) return 0;
      // Several cables in one socket spread towards where they have to go.
      const to = other.at.clone().sub(t.at);
      return THREE.MathUtils.clamp(Math.atan2(to.x * t.dir.z - to.z * t.dir.x, to.dot(t.dir)), -0.6, 0.6);
    };
    for (const [a, b] of links) {
      const cable = (this.pool[this.active] ??= new Cable());
      this.active++;
      if (!cable.mesh.parent) this.group.add(cable.mesh);
      const line = route(a, b, field, hash(a.id + b.id), [fan(a, b), fan(b, a)]);
      field.occupy(line.filter((_, i) => i % 3 === 0));
      cable.set(channel, [a, b], line);
    }
  }

  /** Sim event `signal`: light runs from the part that switched through all cables of the circuit. */
  signal(e: SimEvent): void {
    const { channel, on } = (e.data ?? {}) as { channel?: string; on?: boolean };
    const cables = this.pool.slice(0, this.active).filter((c) => c.channel === channel);
    const reached = new Map<string, number>();
    for (const c of cables) for (const t of c.ends) if (t.part === e.part) reached.set(t.id, 0);
    const open = new Set(cables);
    for (let more = true; more;) {
      more = false;
      for (const c of open) {
        const i = c.ends.findIndex((t) => reached.has(t.id));
        if (i < 0) continue;
        const start = reached.get(c.ends[i]!.id)!;
        c.pulse(start, i === 0, on === true);
        reached.set(c.ends[1 - i]!.id, start + c.length);
        open.delete(c);
        more = true;
      }
    }
  }

  dispose(): void {
    for (const c of this.pool) c.dispose();
    this.pool = [];
    this.active = 0;
    this.group.removeFromParent();
  }
}

/** Stable angle from a name. */
function hash(s: string): number {
  let h = 7;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 9973;
  return (h / 9973) * 2 * Math.PI;
}
