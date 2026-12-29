import * as THREE from 'three/webgpu';
import type { PartInstance, SimWorld } from '../../sim/index.ts';
import { PUDDLE } from '../../sim/water.ts';
import { markEffect } from '../engine-materials.ts';
import { T } from '../engine-tsl.ts';
import type { N } from '../engine-tsl.ts';
import type { FuseFire } from '../vfx/index.ts';
import type { ViewContext } from '../view.ts';
import { caught, delayOf, JUMP, jointsOf, passesOn, soaked } from './_anschluss.ts';
import type { Joint } from './_anschluss.ts';

/**
 * Second copy of a mesh for the time in which its material bends it, hidden until `swap(true)`. A mesh that changes shape in
 * its shader makes the renderer redraw the shadow maps in every frame, so the untouched part keeps its plain material.
 * Both are in the scene from the start, so both get compiled with the level.
 */
export class Twin {
  readonly changed: THREE.Mesh;

  constructor(readonly plain: THREE.Mesh) {
    this.changed = plain.clone();
    this.changed.castShadow = this.changed.receiveShadow = true;
    this.changed.visible = false;
    plain.parent!.add(this.changed);
  }

  swap(on: boolean): void {
    this.changed.visible = on;
    this.plain.visible = !on;
  }
}

const PIECES = 6;

/** What the burning shader knows about one cord: it looks the values up in the `userData` of the mesh, see `burning`. */
type Values = Record<string, number | THREE.Vector2 | THREE.Vector3>;
/** One number in there. */
class Dial {
  constructor(private at: Values, private name: string, value: number) {
    at[name] = value;
  }
  get value(): number {
    return this.at[this.name] as number;
  }
  set value(v: number) {
    this.at[this.name] = v;
  }
}

/**
 * Burning copy of the cord's material. One for all cords that share the plain one, with the same nodes for all of them:
 * a shader of its own for each cord would cost a twentieth of a second per cord on a tablet. The nodes read from the mesh
 * and not from the material (`lookUp`), because the shadow pass draws with a material of its own.
 */
const burnt = new WeakMap<THREE.Material, THREE.Material>();
const shaders = new WeakMap<object, object>();
function burning(plain: THREE.Material, time: N): THREE.Material {
  let m = burnt.get(plain);
  if (m) return m;
  let nodes = shaders.get(time);
  if (!nodes) shaders.set(time, (nodes = burningNodes(time)));
  m = Object.assign(plain.clone(), nodes);
  m.name = 'schnur';
  burnt.set(plain, m);
  return m;
}

function burningNodes(time: N): object {
  const look = (name: string, type = 'float'): N => T.userData(name, type);
  const [long, scale, glow] = [look('_long'), look('_scale'), look('_glow')];
  const s = T.attribute('uv1', 'vec2').x;
  // distance to the nearest unburnt piece in metres: positive inside it
  let d: N = T.float(-9);
  for (let i = 0; i < PIECES; i++) {
    const p = look(`_piece${i}`, 'vec2');
    d = d.max(s.sub(p.x).min(p.y.sub(s)));
  }
  d = d.mul(long);
  const grain = T.mx_noise_float(T.positionLocal.mul(scale.mul(700)));
  const edge = T.varying(d).add(grain.mul(0.0011));
  const gone = edge.smoothstep(0.0006, -0.0012);
  const ash = T.mix(T.vec3(0.010, 0.009, 0.0085), T.vec3(0.19, 0.18, 0.17), grain.mul(0.5).add(0.5).pow(3).mul(0.8));
  const scorched = edge.smoothstep(0.007, 0.0008); // the braid browns before it burns
  // glowing rim, then embers that die away over two centimetres behind it
  const flick = T.sin(time.mul(23).add(T.varying(s).mul(400))).mul(0.2).add(0.8);
  const rim = T.exp(edge.abs().mul(-650)).mul(edge.smoothstep(0.004, 0.0));
  const trail = T.exp(edge.min(0).mul(130)).mul(gone).mul(grain.smoothstep(-0.25, 0.7));
  const slow = T.sin(time.mul(3.1).add(T.varying(s).mul(260))).mul(0.3).add(0.7);
  const smoulder = gone.mul(look('_ember')).mul(T.varying(s).lessThanEqual(look('_emberTo')).select(T.float(1), T.float(0))).mul(grain.smoothstep(-0.1, 0.75)).mul(slow);
  // ash is thinner than cord; normals are unit length in the space of the mesh, whose scale undoes the compression
  const inward = T.float(CORD_R * 0.44).div(scale);
  const thin = d.smoothstep(0.0004, -0.002);
  // Water in the cord: dark and shiny, and it creeps a little further than the puddle. Nothing glows in there.
  const puddle = look('_wet', 'vec3');
  const wet = T.positionWorld.xz.sub(puddle.xy).length().add(grain.mul(0.003)).smoothstep(puddle.z.add(0.014), puddle.z.add(0.003));
  const dry = wet.oneMinus();
  const crumble = T.sin(s.mul(long.mul(900))).add(T.sin(s.mul(long.mul(1570)).add(1))).mul(0.12).add(1);
  return {
    colorNode: T.mix(T.materialColor.rgb.mul(T.mix(T.vec3(1), T.vec3(0.18, 0.10, 0.06), scorched)), ash, gone).mul(T.mix(T.vec3(1), T.vec3(0.21, 0.18, 0.17), wet)),
    roughnessNode: T.mix(T.mix(T.materialRoughness, T.float(0.95), gone), T.float(0.15), wet),
    emissiveNode: T.vec3(1, 0.33, 0.06).mul(rim.mul(flick).mul(glow).mul(46))
      .add(T.vec3(1, 0.13, 0.015).mul(trail.mul(glow).mul(9).add(smoulder.mul(7)))).mul(dry),
    positionNode: T.positionLocal.sub(T.normalLocal.mul(inward.mul(thin).mul(crumble))),
  };
}

/**
 * Fuse cord that burns. The mesh carries the share of its length (0…1) in its second UV set (`Bogen`), so any number of
 * flames can eat it from any side: behind them it is thin, black and crumbly, right at them it glows.
 */
export class Cord {
  /** Brightness of the glowing ends. */
  readonly glow: { value: number };
  /** Cord up to this share keeps smouldering … */
  readonly emberTo: { value: number };
  /** … this strongly. */
  readonly ember: { value: number };
  /** Metres. */
  length = 0;
  private values: Values;
  private line: Float32Array = new Float32Array(3);
  private twin: Twin;
  private whole = true;
  private wet = false;
  private middle = new THREE.Vector3();

  constructor(readonly mesh: THREE.Mesh, ctx: ViewContext) {
    this.twin = new Twin(mesh);
    const { changed } = this.twin;
    this.values = changed.userData as Values;
    this.glow = new Dial(this.values, '_glow', 0);
    this.emberTo = new Dial(this.values, '_emberTo', 0);
    this.ember = new Dial(this.values, '_ember', 0);
    for (let i = 0; i < PIECES; i++) this.values[`_piece${i}`] = new THREE.Vector2(2, 2);
    this.values['_wet'] = new THREE.Vector3(0, 0, -1);
    this.measure();
    changed.material = burning(mesh.material as THREE.Material, ctx.time);
  }

  /** Call when the geometry has changed. */
  measure(): void {
    this.line = centreLine(this.mesh);
    this.length = 0;
    for (let i = 3; i < this.line.length; i += 3) this.length += Math.hypot(this.line[i]! - this.line[i - 3]!, this.line[i + 1]! - this.line[i - 2]!, this.line[i + 2]! - this.line[i - 1]!);
    this.values['_long'] = this.length;
    this.values['_scale'] = scaleOf(this.mesh);
  }

  /** Unburnt pieces [a, b, a, b, …] as shares of the length. */
  set(rest: readonly number[]): void {
    this.whole = rest.length === 2 && rest[0]! <= 1e-6 && rest[1]! >= 1 - 1e-6;
    this.twin.swap(!this.whole || this.wet);
    for (let i = 0; i < PIECES; i++) {
      const [a, b] = [rest[i * 2], rest[i * 2 + 1]];
      const v = this.values[`_piece${i}`] as THREE.Vector2;
      if (a === undefined || b === undefined) v.set(2, 2);
      // an end that was never lit is no burning edge
      else v.set(a <= 1e-6 ? -1 : a, b >= 1 - 1e-6 ? 2 : b);
    }
  }

  /** Call every frame while there is water in the level, before `set`: shows where the cord lies in a puddle. */
  soak(world: SimWorld): void {
    if (!world.jets.length) return;
    this.at(0.5, this.middle);
    let best: { x: number; z: number; r: number } | null = null;
    let d = this.length / 2 + 0.02;
    for (const { puddle } of world.jets) {
      if (!puddle || Math.abs(puddle.at.y - this.middle.y) > PUDDLE.above) continue;
      const e = Math.hypot(puddle.at.x - this.middle.x, puddle.at.z - this.middle.z) - puddle.r;
      if (e < d) [best, d] = [{ x: puddle.at.x, z: puddle.at.z, r: puddle.r }, e];
    }
    this.wet = best !== null;
    (this.values['_wet'] as THREE.Vector3).set(best?.x ?? 0, best?.z ?? 0, best?.r ?? -1);
    // Its material may move the vertices, which makes the renderer draw all shadows again in every frame. Only a flame does.
    this.twin.changed.castShadow = !this.wet || !this.whole;
    this.twin.swap(!this.whole || this.wet);
  }

  /** Middle of the cord at share s, in the space of `space` (an ancestor of the mesh); default: world. */
  at(s: number, out: THREE.Vector3): THREE.Vector3 {
    const n = this.line.length / 3 - 1;
    const f = THREE.MathUtils.clamp(s, 0, 1) * n;
    const i = Math.min(n - 1, Math.floor(f));
    const t = f - i;
    const q = (k: number): number => this.line[i * 3 + k]! * (1 - t) + this.line[i * 3 + 3 + k]! * t;
    out.set(q(0), q(1), q(2));
    this.mesh.updateWorldMatrix(true, false);
    return out.applyMatrix4(this.mesh.matrixWorld);
  }

  /** Metres from here to the puddle; negative inside it. */
  dryness(s: number): number {
    const w = this.values['_wet'] as THREE.Vector3;
    const p = this.at(s, this.middle);
    return Math.hypot(p.x - w.x, p.z - w.y) - w.z;
  }

  /** Everything that shows this cord, for hanging it onto a pivot. */
  get meshes(): THREE.Mesh[] {
    return [this.mesh, this.twin.changed];
  }
}

const CORD_R = 0.0029;
const scaleOf = (m: THREE.Mesh): number => m.getWorldScale(new THREE.Vector3()).x || 1;

/** Middle of the tube at 65 equal steps of its arc share, in mesh space. */
function centreLine(mesh: THREE.Mesh): Float32Array {
  const K = 64;
  const p = mesh.geometry.attributes['position'] as THREE.BufferAttribute;
  const s = mesh.geometry.attributes['uv1'] as THREE.BufferAttribute;
  const rings = new Map<number, [number, number, number, number]>();
  for (let i = 0; i < p.count; i++) {
    const k = Math.round(s.getX(i) * 4096);
    const r = rings.get(k) ?? [0, 0, 0, 0];
    r[0] += p.getX(i);
    r[1] += p.getY(i);
    r[2] += p.getZ(i);
    r[3]++;
    rings.set(k, r);
  }
  const keys = [...rings.keys()].sort((a, b) => a - b);
  const out = new Float32Array((K + 1) * 3);
  for (let i = 0, j = 0; i <= K; i++) {
    const want = (i / K) * 4096;
    while (j < keys.length - 2 && keys[j + 1]! < want) j++;
    const [a, b] = [keys[j]!, keys[Math.min(j + 1, keys.length - 1)]!];
    const t = b > a ? THREE.MathUtils.clamp((want - a) / (b - a), 0, 1) : 0;
    const [ra, rb] = [rings.get(a)!, rings.get(b)!];
    for (let k = 0; k < 3; k++) out[i * 3 + k] = (ra[k]! / ra[3]) * (1 - t) + (rb[k]! / rb[3]) * t;
  }
  return out;
}

// ------------------------------------------------------------------------------------- pieces between two parts

const SIDES = 8;
const RINGS = 28;
/** Rings of one red whipping, and its length. */
const WHIP = 6;
const WHIP_LENGTH = 0.008;
/** As in pipeline/parts/d_lib.py: metres per repeat of the texture, whose left half is the braid and right half the whipping. */
const REPEAT = 0.02;

/** Tube through `points` with a whipping where it is tied on, always with the same number of vertices. */
class Tube {
  readonly geometry = new THREE.BufferGeometry();
  private rings = RINGS + 2 * WHIP + 4;
  private pos = new THREE.Float32BufferAttribute(new Float32Array(this.rings * (SIDES + 1) * 3), 3);
  private nor = new THREE.Float32BufferAttribute(new Float32Array(this.rings * (SIDES + 1) * 3), 3);
  private uv = new THREE.Float32BufferAttribute(new Float32Array(this.rings * (SIDES + 1) * 2), 2);
  private arc = new THREE.Float32BufferAttribute(new Float32Array(this.rings * (SIDES + 1) * 2), 2);

  constructor() {
    const index: number[] = [];
    const strip = (from: number, n: number): void => {
      for (let i = from; i < from + n - 1; i++) for (let k = 0; k < SIDES; k++) {
        const [a, b] = [i * (SIDES + 1) + k, (i + 1) * (SIDES + 1) + k];
        index.push(a, a + 1, b + 1, a, b + 1, b);
      }
    };
    strip(0, RINGS);
    strip(RINGS, WHIP + 2);
    strip(RINGS + WHIP + 2, WHIP + 2);
    this.geometry.setAttribute('position', this.pos);
    this.geometry.setAttribute('normal', this.nor);
    this.geometry.setAttribute('uv', this.uv);
    this.geometry.setAttribute('uv1', this.arc);
    this.geometry.setIndex(index);
    this.lay([new THREE.Vector3(), new THREE.Vector3(0.01, 0, 0)], [0.003, 0.003], [false, false]);
  }

  /** Points of the middle line at equal distances. */
  lay(points: THREE.Vector3[], r: readonly [number, number], tied: readonly [boolean, boolean]): THREE.Vector3[] {
    const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
    curve.arcLengthDivisions = 160;
    const length = curve.getLength();
    const frames = this.frames(curve);
    const at = (u: number): Frame => {
      const f = u * (RINGS - 1);
      const i = Math.min(RINGS - 2, Math.floor(f));
      const [a, b, t] = [frames[i]!, frames[i + 1]!, f - i];
      return { p: a.p.clone().lerp(b.p, t), n: a.n.clone().lerp(b.n, t).normalize(), b: a.b.clone().lerp(b.b, t).normalize() };
    };
    const radius = (u: number): number => r[0] + (r[1] - r[0]) * u;
    for (let i = 0; i < RINGS; i++) this.ring(i, frames[i]!, radius(i / (RINGS - 1)), i / (RINGS - 1), length, 0);
    const w = Math.min(1, WHIP_LENGTH / length);
    [0, 1].forEach((e) => {
      const first = RINGS + e * (WHIP + 2);
      for (let i = 0; i < WHIP + 2; i++) {
        const t = THREE.MathUtils.clamp((i - 1) / (WHIP - 1), 0, 1);
        const u = e ? 1 - w + w * t : w * t;
        // the outermost rings close the tube
        const open = tied[e] && i > 0 && i < WHIP + 1;
        this.ring(first + i, at(u), open ? (radius(u) + 0.0007) * (1 - 0.22 * (2 * t - 1) ** 8) : 0, u, length, 0.5);
      }
    });
    for (const a of [this.pos, this.nor, this.uv, this.arc]) a.needsUpdate = true;
    this.geometry.computeBoundingSphere();
    this.geometry.computeBoundingBox();
    return frames.map((f) => f.p);
  }

  /** Carried along without twist; the seam of the texture starts at the bottom. */
  private frames(curve: THREE.Curve<THREE.Vector3>): Frame[] {
    const n = new THREE.Vector3(0, 1, 0);
    let before: THREE.Vector3 | null = null;
    return Array.from({ length: RINGS }, (_, i) => {
      const u = i / (RINGS - 1);
      const t = curve.getTangentAt(u);
      if (before) n.applyQuaternion(_q.setFromUnitVectors(before, t));
      n.addScaledVector(t, -n.dot(t));
      if (n.lengthSq() < 1e-6) n.set(1, 0, 0).addScaledVector(t, -t.x);
      n.normalize();
      before = t;
      return { p: curve.getPointAt(u), n: n.clone(), b: new THREE.Vector3().crossVectors(t, n) };
    });
  }

  private ring(i: number, f: Frame, r: number, share: number, length: number, u0: number): void {
    for (let k = 0; k <= SIDES; k++) {
      const [c, s] = [-Math.cos((2 * Math.PI * k) / SIDES), -Math.sin((2 * Math.PI * k) / SIDES)];
      _n.set(0, 0, 0).addScaledVector(f.n, c).addScaledVector(f.b, s);
      const v = i * (SIDES + 1) + k;
      this.nor.setXYZ(v, _n.x, _n.y, _n.z);
      this.pos.setXYZ(v, f.p.x + _n.x * r, f.p.y + _n.y * r, f.p.z + _n.z * r);
      this.uv.setXY(v, u0 + (0.5 * k) / SIDES, (share * length) / REPEAT);
      this.arc.setXY(v, share, 0.5);
    }
  }
}
interface Frame { p: THREE.Vector3; n: THREE.Vector3; b: THREE.Vector3 }
const _q = new THREE.Quaternion();
const _n = new THREE.Vector3();

interface Piece {
  holder: THREE.Group;
  tube: Tube;
  cord: Cord;
  rim: ChalkRim;
  joint: Joint | null;
  /** Per end (a, b): has the fire been there? */
  been: [boolean, boolean];
  /** Which end the fire comes from, and when it got there. `stop`: share of the way at which it dies in the water. */
  lit: { end: 0 | 1; at: number; stop: number } | null;
}

/**
 * The pieces of cord that one view draws between its part and others (`_anschluss.ts` says where). Made in load() like
 * everything else, laid whenever the machine has been rebuilt. They burn in the time that the simulation takes to jump.
 */
export class Links {
  private pieces: Piece[];
  private key = '';

  constructor(private group: THREE.Group, cord: THREE.Mesh, count: number, ctx: ViewContext, private fire: FuseFire, private hiss: (at: THREE.Vector3) => void) {
    this.fire.size = 0.9;
    this.pieces = Array.from({ length: count }, () => {
      const holder = new THREE.Group();
      holder.visible = false;
      group.add(holder);
      const tube = new Tube();
      const mesh = new THREE.Mesh(tube.geometry, cord.material);
      mesh.name = 'schnurstueck';
      mesh.castShadow = mesh.receiveShadow = true;
      holder.add(mesh);
      group.updateMatrixWorld(true);
      const rim = new ChalkRim();
      holder.add(rim.mesh);
      return { holder, tube, cord: new Cord(mesh, ctx), rim, joint: null, been: [false, false], lit: null };
    });
  }

  lay(part: PartInstance, world: SimWorld): void {
    const joints = jointsOf(world).filter((j) => j.route && j.a.part === part);
    const routes = joints.map((j) => j.route);
    this.group.updateMatrixWorld(true);
    // Most changes on the table happen somewhere else.
    const key = JSON.stringify([this.group.matrixWorld.elements, routes]);
    const same = key === this.key;
    this.key = key;
    this.pieces.forEach((p, i) => {
      const r = routes[i];
      p.joint = joints[i] ?? null;
      p.lit = null;
      p.been = [false, false];
      p.holder.visible = !!r;
      p.cord.set([0, 1]);
      p.cord.glow.value = 0;
      if (!r || same) return;
      const local = r.points.map((q) => this.group.worldToLocal(new THREE.Vector3(q.x, q.y, q.z)));
      p.rim.lay(p.tube.lay(local, r.r, r.tied));
      p.cord.measure();
    });
  }

  update(dt: number, world: SimWorld): void {
    this.fire.on = false;
    for (const p of this.pieces) {
      if (!p.joint) continue;
      p.cord.soak(world);
      const ends = [p.joint.a, p.joint.b] as const;
      for (const end of [0, 1] as const) {
        if (p.lit || p.been[end] || !caught(ends[end])) continue;
        p.been[end] = true;
        if (passesOn(ends[end])) p.lit = { end, at: world.time, stop: 2 };
      }
      if (!p.lit) continue;
      const from = ends[p.lit.end];
      let q = THREE.MathUtils.clamp((world.time - p.lit.at - delayOf(from)) / JUMP, 0, 1);
      // What is wet does not catch fire, so the flame must not arrive there: it goes out where the water begins.
      if (p.lit.stop > 1 && q > 0 && q < 1) {
        const there = p.cord.dryness(p.lit.end ? 1 - q : q);
        if (there < 0 && soaked(world, ends[1 - p.lit.end]!)) {
          p.lit.stop = q;
          this.hiss(p.cord.at(p.lit.end ? 1 - q : q, new THREE.Vector3()));
        }
      }
      const out = q >= p.lit.stop;
      q = Math.min(q, p.lit.stop);
      p.cord.set(q >= 1 ? [] : p.lit.end ? [0, 1 - q] : [q, 1]);
      const burns = q > 0 && q < 1 && !out;
      p.cord.glow.value = burns ? 1 : p.cord.glow.value * Math.exp(-dt * 4);
      if (!burns) continue;
      this.fire.on = true;
      p.cord.at(p.lit.end ? 1 - q : q, this.fire.position);
    }
  }

  dispose(): void {
    this.fire.release();
    for (const p of this.pieces) {
      p.tube.geometry.dispose();
      p.rim.mesh.geometry.dispose();
    }
  }
}

// ------------------------------------------------------------------------------------------------------ chalk rim

/** Half the width of the light rim under a cord, metres. The cord itself is 6 mm thick. */
const RIM = 0.0068;
const RIM_POINTS = 33;

/** A chalk line under a cord, only while building: on dark tables a grey cord could not be seen, let alone grabbed. */
export class ChalkRim {
  readonly mesh: THREE.Mesh;
  private pos = new THREE.Float32BufferAttribute(new Float32Array(RIM_POINTS * 6), 3);

  constructor() {
    const g = new THREE.BufferGeometry();
    const [up, side, index]: [number[], number[], number[]] = [[], [], []];
    for (let i = 0; i < RIM_POINTS; i++) {
      up.push(0, 1, 0, 0, 1, 0);
      side.push(-1, i / (RIM_POINTS - 1), 1, i / (RIM_POINTS - 1));
      if (i) index.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i, 2 * i - 1, 2 * i + 1);
    }
    g.setAttribute('position', this.pos);
    g.setAttribute('normal', new THREE.Float32BufferAttribute(up, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(side, 2));
    g.setIndex(index);
    this.mesh = markEffect(new THREE.Mesh(g, chalk()));
    this.mesh.name = 'Kreiderand';
  }

  /** Along points in the space of the parent; what climbs off the table has no line. */
  lay(line: readonly THREE.Vector3[]): this {
    const p = new THREE.Vector3();
    const at = (i: number): THREE.Vector3 => {
      const f = (THREE.MathUtils.clamp(i, 0, RIM_POINTS - 1) / (RIM_POINTS - 1)) * (line.length - 1);
      const k = Math.min(line.length - 2, Math.floor(f));
      return new THREE.Vector3().lerpVectors(line[k]!, line[k + 1]!, f - k);
    };
    for (let i = 0; i < RIM_POINTS; i++) {
      p.copy(at(i));
      const [to, from] = [at(i + 1).sub(p).setY(0), at(i - 1).sub(p).setY(0).negate()];
      const d = to.clone().add(from);
      const w = p.y < 0.006 && d.lengthSq() > 1e-12 ? RIM : 0;
      // Inside a tight bend the line would fold over itself: there it ends before the middle of the bend.
      const step = d.length() / 2;
      const turn = step > 0 && to.lengthSq() > 0 && from.lengthSq() > 0 ? (from.x * to.z - from.z * to.x) / (from.length() * to.length()) : 0;
      const side = (sgn: number): number => (sgn * turn > 1e-3 ? Math.min(w, (0.8 * step) / (sgn * turn)) : w);
      d.normalize();
      this.pos.setXYZ(2 * i, p.x - d.z * side(1), 0.0009, p.z + d.x * side(1));
      this.pos.setXYZ(2 * i + 1, p.x + d.z * side(-1), 0.0009, p.z - d.x * side(-1));
    }
    this.pos.needsUpdate = true;
    this.mesh.geometry.computeBoundingSphere();
    return this;
  }
}

const visible = T.uniform(1);
/** One value for all cords of a level: the lines go out while the first parts start moving. */
export function fadeChalk(world: SimWorld): void {
  visible.value = world.time > 0 ? Math.exp(-world.time * 12) : 1;
}
let shared: THREE.Material | null = null;
function chalk(): THREE.Material {
  if (shared) return shared;
  // Lit by the room like everything on the table, so that it is no brighter in the observatory than in the kitchen.
  const m = new THREE.MeshStandardNodeMaterial({ color: 0xf4ecda, roughness: 1, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  (m as N).opacityNode = T.uv().x.abs().smoothstep(1, 0.72).mul(0.6).mul(visible);
  (m as N).emissiveNode = T.vec3(0.05, 0.045, 0.036);
  (m as N).mrtNode = T.mrt({ velocity: T.vec4(0) }); // the motion of the table under it
  m.name = 'Kreiderand';
  m.polygonOffset = true;
  m.polygonOffsetFactor = -1;
  m.polygonOffsetUnits = -2;
  return (shared = m);
}
