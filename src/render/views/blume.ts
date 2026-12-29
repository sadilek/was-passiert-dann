import * as THREE from 'three/webgpu';
import type { PartInstance, SimEvent, SimWorld } from '../../sim/index.ts';
import { BUD as STOP, UPRIGHT } from '../../sim/parts/blume.ts';
import { lookUp, perMaterial } from '../engine-common.ts';
import type { EffectLight } from '../engine-lights.ts';
import { ownMaterial } from '../engine-materials.ts';
import { T } from '../engine-tsl.ts';
import type { N } from '../engine-tsl.ts';
import { Moving, trackMotion } from '../moving.ts';
import { Dice } from '../vfx/index.ts';
import { FireView } from './_feuer.ts';

/**
 * The flower grows out of a few flat templates (pipeline/parts/d_blume.py): one petal, one leaf, one sepal, a straight stem
 * and the golden middle. Every petal is a curve in the plane through the axis of the blossom, given by its angle to that
 * axis at the root and by how much it turns along its length; across, it is a piece of a circle. A bud and an open blossom
 * differ only in these numbers, so whatever lies between them is a real flower on its way.
 *
 * The vertices are written by the CPU, and only while something moves.
 */

/** Where the stem leaves the soil, and its length. */
const SOIL = 0.062;
const STEM = 0.142;
/** Sections of the stem. */
const JOINTS = 28;

/** From the outside in: number, length, angle at the root, turn along the petal, when it opens (share of the whole time). */
const LAYERS: readonly (readonly [number, number, number, number, number])[] = [
  [13, 0.93, 82, 32, 0.00],
  [12, 0.86, 66, 20, 0.06],
  [10, 0.74, 50, 9, 0.12],
  [8, 0.59, 36, -3, 0.18],
  [6, 0.43, 25, -12, 0.24],
];
/** Share of the whole time that one petal takes. */
const TAKES = 0.7;
const SEPALS = 8;
/** Outer petals in the bud: distance from the axis, angle at the root and turn inwards (degrees), length as a share. */
const BUD = { r: 0.0030, root: 66, turn: 128 };
/** Between the outer petals of the bud, which are a little rolled, and the sepals. */
const GAP = 0.0020;
/** Radius of the bud over that of the arc on which its sepals lie, without the distance from the axis. */
const BULGE = 1 - Math.cos((BUD.root * Math.PI) / 180);
/**
 * Length of the bud petals as a share. From `UPRIGHT` on the bud is as big as the ball that stops beams in the sim: from
 * the same moment on, a beam has to end at it in the picture too, and not in the air in front of it.
 */
const budSize = (grown: number, petal: number): number => {
  const full = (((STOP.r - BUD.r) / BULGE - GAP) * BUD.turn * RAD) / petal;
  return mix(mix(0.42, full, smooth(grown / UPRIGHT)), 0.95, smooth((grown - 0.5) / 0.5));
};
/** On the stem: where (share of the length), side (degrees), size. */
const LEAVES: readonly (readonly [number, number, number])[] = [[0.08, 72, 1.2], [0.19, -76, 1.1], [0.32, 128, 0.85], [0.44, -125, 0.6]];

const RAD = Math.PI / 180;
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const smooth = (t: number): number => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};
/** Arrives with a little swing beyond 1. */
const spring = (t: number, over: number): number => {
  const x = Math.min(1, Math.max(0, t)) - 1;
  return 1 + (over + 1) * x * x * x + over * x * x;
};

/** Flat piece of the model: length along x, height y, across z. */
interface Template { x: Float32Array; y: Float32Array; z: Float32Array; u: Float32Array; v: Float32Array; index: number[]; count: number; long: number }

function template(mesh: THREE.Mesh | undefined, model: THREE.Object3D): Template | null {
  if (!mesh?.isMesh) return null;
  model.updateWorldMatrix(true, true);
  let holder: THREE.Object3D | null = mesh;
  while (holder && !holder.userData['ursprung']) holder = holder.parent;
  const at = holder?.userData['ursprung'] as [number, number, number] | undefined;
  if (!at) return null;
  const m = model.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
  const { position, uv } = mesh.geometry.attributes as Record<'position' | 'uv', THREE.BufferAttribute>;
  const n = position.count;
  const f = (): Float32Array => new Float32Array(n);
  const t: Template = { x: f(), y: f(), z: f(), u: f(), v: f(), index: Array.from(mesh.geometry.index!.array), count: n, long: 0 };
  const p = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    p.fromBufferAttribute(position, i).applyMatrix4(m);
    t.x[i] = p.x - at[0];
    t.y[i] = p.y - at[1];
    t.z[i] = p.z - at[2];
    t.u[i] = uv.getX(i);
    t.v[i] = uv.getY(i);
    t.long = Math.max(t.long, t.x[i]!);
  }
  return t;
}

/** Several copies of templates in one mesh with vertices from the CPU. */
class Growth {
  readonly mesh: THREE.Mesh;
  readonly data: Moving;
  /** First vertex of every copy. */
  readonly start: number[] = [];

  /** @param dark how much light reaches a sheet at a share of its length: little where others lie on top of it */
  constructor(readonly parts: Template[], material: THREE.Material, name: string, dark: (part: number, along: number) => number) {
    let n = 0;
    const index: number[] = [];
    for (const t of parts) {
      this.start.push(n);
      for (const i of t.index) index.push(i + n);
      n += t.count;
    }
    const uv = new Float32Array(n * 2);
    const shade = new Float32Array(n * 3);
    parts.forEach((t, k) => {
      for (let i = 0; i < t.count; i++) {
        uv.set([t.u[i]!, t.v[i]!], (this.start[k]! + i) * 2);
        shade.fill(dark(k, t.x[i]! / t.long), (this.start[k]! + i) * 3, (this.start[k]! + i) * 3 + 3);
      }
    });
    this.data = new Moving(n, index, uv);
    this.data.geometry.setAttribute('color', new THREE.BufferAttribute(shade, 3));
    this.mesh = new THREE.Mesh(this.data.geometry, material);
    this.mesh.name = name;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
  }

  put(i: number, p: THREE.Vector3, n: THREE.Vector3): void {
    const { pos, nor } = this.data, o = i * 3;
    pos[o] = p.x;
    pos[o + 1] = p.y;
    pos[o + 2] = p.z;
    nor[o] = n.x;
    nor[o + 1] = n.y;
    nor[o + 2] = n.z;
  }
}

/** Origin and axes: `y` along the axis, `x` and `z` across it. */
interface Frame { o: THREE.Vector3; x: THREE.Vector3; y: THREE.Vector3; z: THREE.Vector3 }
const frame = (): Frame => ({ o: new THREE.Vector3(), x: new THREE.Vector3(), y: new THREE.Vector3(), z: new THREE.Vector3() });

/** How one sheet stands around an axis. Angles in radians against the axis, lengths in metres. */
interface Pose {
  /** Direction around the axis. */
  around: number;
  size: number;
  /** Distance from the axis and height at the root. */
  r: number;
  h: number;
  root: number;
  turn: number;
  /** Curvature across, 1/m; `hug` instead takes it from the distance to the axis, as in a bud. */
  cup: number;
  hug: number;
  /** Rolled about its own middle line. */
  roll: number;
}

const SHEEN = lookUp('_sheen', 'float');
const _p = new THREE.Vector3();
const _n = new THREE.Vector3();
const _r = new THREE.Vector3();
const _s = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();

/**
 * Lays one sheet of `g`. While the flower grows this runs for five thousand vertices in every frame; written with short-lived
 * lists and vectors it left half a megabyte behind each time, and clearing that away stopped the picture.
 */
function bend(g: Growth, k: number, f: Frame, pose: Pose): void {
  const t = g.parts[k]!, { pos, nor } = g.data, { x: ox, y: oy, z: oz } = f.o, { x: ux, y: uy, z: uz } = f.y;
  const ca = Math.cos(pose.around), sa = Math.sin(pose.around);
  _r.copy(f.x).multiplyScalar(ca).addScaledVector(f.z, sa);
  _s.copy(f.x).multiplyScalar(-sa).addScaledVector(f.z, ca);
  const { x: rx, y: ry, z: rz } = _r, { x: sx, y: sy, z: sz } = _s;
  const { size, root, h, hug } = pose, long = t.long * size, c = pose.turn / long;
  const sr = Math.sin(pose.roll), cr = Math.cos(pose.roll), sinRoot = Math.sin(root), cosRoot = Math.cos(root);
  for (let i = 0, o = g.start[k]! * 3; i < t.count; i++, o += 3) {
    const s = t.x[i]! * size, a = root + c * s, sin = Math.sin(a), cos = Math.cos(a);
    // the middle line is an arc
    const straight = Math.abs(c) < 1e-3;
    const r = pose.r + (straight ? sinRoot * s : (cosRoot - cos) / c), dh = straight ? cosRoot * s : (sin - sinRoot) / c;
    const cup = mix(pose.cup, 1 / Math.max(r, 0.0032), hug);
    // in the plane across: towards the inner side of the sheet
    const w = t.z[i]! * size, e = cup * w, ns = -Math.sin(e), nn = Math.cos(e), flat = Math.abs(e) < 1e-3;
    const across = flat ? w : -ns / cup, deep = flat ? (cup * w * w) / 2 : (1 - nn) / cup, lift = t.y[i]! * size;
    const x0 = across + ns * lift, y0 = deep + nn * lift, x = x0 * cr - y0 * sr, y = x0 * sr + y0 * cr;
    const nx = ns * cr - nn * sr, ny = ns * sr + nn * cr;
    const out = r - cos * y, up = h + dh + sin * y, nOut = -cos * ny, nUp = sin * ny;
    pos[o] = ox + rx * out + ux * up + sx * x;
    pos[o + 1] = oy + ry * out + uy * up + sy * x;
    pos[o + 2] = oz + rz * out + uz * up + sz * x;
    nor[o] = rx * nOut + ux * nUp + sx * nx;
    nor[o + 1] = ry * nOut + uy * nUp + sy * nx;
    nor[o + 2] = rz * nOut + uz * nUp + sz * nx;
  }
}

/**
 * Seconds after the bud has begun to open at which the butterfly sets out, and how long it is on its way. It has to sit
 * before the card with the result comes, 2.6 s after the goal (App.won).
 */
const GUEST = 0.35;
const FLIGHT = 1.75;

/** Goal: a flower that hangs its head, drinks, stands up and opens. */
export class BlumeView extends FireView {
  private green?: Growth;
  private bloom?: Growth;
  private stem: Frame[] = Array.from({ length: JOINTS + 1 }, frame);
  private head = frame();
  private soil?: THREE.MeshStandardNodeMaterial;
  private sun?: THREE.MeshStandardNodeMaterial;
  private glow?: { value: number };
  private light!: EffectLight;
  private made: THREE.Material[] = [];
  private shown = '';
  private damp = 0;
  private warm = 0;
  /** 0…1: light falls on the closed bud. */
  private lamp = 0;
  private guest?: { root: THREE.Group; wings: [THREE.Object3D, THREE.Object3D] };
  /** Seconds since the bud has begun to open. */
  private since = -1;
  private rolls: number[] = [];

  override async load(part: PartInstance): Promise<void> {
    await super.load(part);
    this.light = this.ctx.lights.acquire({ color: 0xffcf9a, intensity: 0, range: 0.8, flicker: 0 });
    const model = this.group.children[0];
    const get = (name: string): THREE.Mesh | undefined => {
      const o = this.node(name);
      let found: THREE.Mesh | undefined;
      o?.traverse((x) => {
        if ((x as THREE.Mesh).isMesh) found ??= x as THREE.Mesh;
      });
      return found;
    };
    const names = ['schnur_blatt', 'schnur_laub', 'schnur_kelch', 'schnur_stiel', 'haut_mitte'] as const;
    const meshes = names.map(get);
    const [petal, leaf, sepal, stalk, heart] = meshes.map((m) => (model ? template(m, model) : null));
    if (petal && leaf && sepal && stalk && heart) {
      const plain = meshes[0]!.material as THREE.MeshStandardNodeMaterial;
      const material = (sheen: number): THREE.MeshStandardNodeMaterial => {
        const m = trackMotion(plain.clone());
        m.side = THREE.DoubleSide;
        m.vertexColors = true;
        // light shines through petals and leaves
        (m as N).emissiveNode = T.materialColor.rgb.mul(SHEEN);
        perMaterial(m, '_sheen', sheen);
        this.made.push(m);
        return m;
      };
      const count = LAYERS.reduce((n, l) => n + l[0], 0);
      this.green = new Growth([stalk, ...LEAVES.map(() => leaf), ...Array.from({ length: SEPALS }, () => sepal)], material(0.12), 'haut_gruen', (k, t) => (k > LEAVES.length ? mix(0.55, 1, smooth(t / 0.5)) : 1));
      const m = material(0.04);
      this.glow = perMaterial(m, '_sheen', 0.04);
      this.bloom = new Growth([heart, ...Array.from({ length: count }, () => petal)], m, 'haut_bluete', (k, t) => (k === 0 ? 1 : mix(0.30, 1, smooth((t - 0.05) / 0.72))));
      const d = new Dice(41);
      this.rolls = Array.from({ length: count }, () => d.soft());
      this.group.add(this.green.mesh, this.bloom.mesh);
    }
    for (const n of names) this.node(n)?.removeFromParent();
    const earth = get('erde');
    if (earth) this.made.push((this.soil = ownMaterial(earth)));
    const sign = get('sonne');
    if (sign) {
      sign.visible = this.params['licht'] === true;
      this.sun = ownMaterial(sign);
      this.sun.emissive.set(0xffb347);
      this.sun.emissiveIntensity = 0;
      this.made.push(this.sun);
    }
    this.guest = this.visitor(get('falter'), get('haut_fluegel'));
  }

  /** A blue butterfly, body along +Z. */
  private visitor(body: THREE.Mesh | undefined, wing: THREE.Mesh | undefined): { root: THREE.Group; wings: [THREE.Object3D, THREE.Object3D] } | undefined {
    if (!body || !wing) return undefined;
    const root = new THREE.Group();
    root.name = 'Schmetterling';
    root.visible = false;
    this.group.add(root);
    this.group.updateMatrixWorld(true);
    const holderOf = (m: THREE.Object3D): THREE.Object3D => {
      let o = m;
      while (!o.userData['ursprung'] && o.parent) o = o.parent;
      return o;
    };
    // Compressed files move the origins of nodes about, so the parts are brought to theirs by hand. The model has its nose at -Z.
    const own = (m: THREE.Mesh, into: THREE.Object3D, mirror: number): void => {
      const at = holderOf(m).userData['ursprung'] as number[];
      const c = new THREE.Mesh(m.geometry, m.material);
      c.name = m.name;
      const local = this.group.matrixWorld.clone().invert().multiply(m.matrixWorld);
      local.premultiply(_m.makeTranslation(-at[0]!, -at[1]!, -at[2]!)).premultiply(_m.makeScale(-mirror, 1, -1));
      local.decompose(c.position, c.quaternion, c.scale);
      c.castShadow = c.receiveShadow = true;
      into.add(c);
    };
    own(body, root, 1);
    const wings = [new THREE.Group(), new THREE.Group()] as [THREE.Group, THREE.Group];
    const paint = ownMaterial<THREE.MeshStandardNodeMaterial>(wing);
    paint.side = THREE.DoubleSide;
    this.made.push(paint);
    wings.forEach((w, i) => {
      own(wing, w, i ? -1 : 1);
      root.add(w);
    });
    for (const m of [body, wing]) holderOf(m).removeFromParent();
    return { root, wings };
  }

  protected override reset(): void {
    this.since = -1;
    this.damp = this.warm = this.lamp = 0;
    this.shown = '';
    if (this.guest) this.guest.root.visible = false;
  }

  override onEvent(e: SimEvent): void {
    if (e.type !== 'done' || !this.fx) return;
    this.since = 0;
    this.pollen();
  }

  protected show(part: PartInstance, _alpha: number, dt: number, _world: SimWorld): void {
    const st = part.state;
    // The picture on the shelf promises what is in it.
    const picture = this.ctx.preview && part.id === 'icon';
    const grown = picture ? 1 : (st['wuchs'] as number);
    const open = picture ? 1 : st['done'] === true ? (st['bluete'] as number) : 0;
    this.damp += ((st['nass'] === true ? 1 : 0) - this.damp) * (1 - Math.exp(-dt * 2.6));
    if (this.soil) {
      this.soil.color.setScalar(1 - 0.62 * this.damp);
      this.soil.roughness = 1 - 0.45 * this.damp;
    }
    this.warm += ((st['hell'] === true ? 1 : 0) - this.warm) * (1 - Math.exp(-dt * 9));
    if (this.sun) this.sun.emissiveIntensity = 0.9 * this.warm;
    this.lamp = this.warm * smooth(grown / UPRIGHT) * (1 - smooth(open / 0.5));
    const key = `${grown.toFixed(5)} ${open.toFixed(5)}`;
    if (key !== this.shown) {
      this.shown = key;
      this.grow(grown, open);
    } else {
      this.green?.data.still();
      this.bloom?.data.still();
    }
    if (this.since >= 0) this.since += dt;
    this.shine();
    this.visit();
  }

  /** The whole plant for a stage of growth 0…1 and a blossom 0…1. */
  private grow(grown: number, open: number): void {
    const { green, bloom } = this;
    if (!green || !bloom) return;
    // A slow start: the bud must not touch a beam before the sim says so. This way it does two pictures before `UPRIGHT`.
    const rise = (grown / 0.5) ** 1.5;
    const up = spring(rise, 1.15);
    const there = smooth(grown / UPRIGHT);
    const petalLong = bloom.parts[1]!.long;
    const budLong = budSize(grown, petalLong);
    /** Radius of the arc on which the sepals lie: that of the outer petals, wider by a gap. */
    const arc = (petalLong * budLong) / (BUD.turn * RAD) + GAP;
    this.raise(up, there, arc * Math.sin(BUD.root * RAD));
    // Leaves follow the stem, the lower ones first; the green comes back.
    const tint = smooth(rise);
    (green.mesh.material as THREE.MeshStandardNodeMaterial).color.setRGB(mix(0.98, 1, tint), mix(0.74, 1, tint), mix(0.40, 1, tint));

    green.data.write(() => {
      this.tube(green, 0);
      LEAVES.forEach(([s, side, size], i) => {
        const life = spring((rise - 0.12 * i) / 0.75, 1.5);
        const at = this.stem[Math.round(s * JOINTS)]!;
        _f.o.copy(at.o);
        _f.x.set(0, 0, 1);
        _f.y.set(0, 1, 0);
        _f.z.set(1, 0, 0);
        bend(green, 1 + i, _f, {
          around: side * RAD, size, r: 0.0010, h: 0, root: mix(100, 38, life) * RAD, turn: mix(72, 52, life) * RAD, cup: mix(60, 10, life), hug: 0, roll: 0,
        });
      });
      const sepalLong = green.parts[1 + LEAVES.length]!.long;
      const [cos, sin] = [Math.cos(BUD.root * RAD), Math.sin(BUD.root * RAD)];
      for (let i = 0; i < SEPALS; i++) {
        const q = spring(open / 0.5, 1.2);
        const size = mix(0.82, 1.16, there);
        bend(green, 1 + LEAVES.length + i, this.head, {
          around: (2 * Math.PI * (i + 0.5)) / SEPALS, size: mix(size, 1, q), r: mix(BUD.r + GAP * cos, 0.0024, q), h: mix(-GAP * sin, -0.0012, q),
          root: mix(BUD.root, 104, q) * RAD, turn: mix(-(size * sepalLong) / arc, 30 * RAD, q), cup: 30, hug: Math.max(0, 1 - q), roll: 0.05,
        });
      }
    });

    bloom.data.write(() => {
      const { head } = this;
      // the golden middle
      const t = bloom.parts[0]!;
      const size = mix(0.42, 1.28, spring((open - 0.25) / 0.7, 1.4));
      for (let i = 0; i < t.count; i++) {
        _p.copy(head.o).addScaledVector(head.x, t.x[i]! * size).addScaledVector(head.y, 0.0012 + t.y[i]! * size).addScaledVector(head.z, t.z[i]! * size);
        // close enough: it is a cushion
        _n.copy(head.y).multiplyScalar(0.0045).addScaledVector(head.x, t.x[i]!).addScaledVector(head.z, t.z[i]!).normalize();
        bloom.put(i, _p, _n);
      }
      let k = 0;
      LAYERS.forEach(([n, long, root, turn, when], layer) => {
        for (let i = 0; i < n; i++, k++) {
          const luck = this.rolls[k]!;
          const q = spring((open - when - 0.025 * (luck + 1)) / TAKES, 1.35);
          const bud = budLong * (1 - 0.06 * layer);
          bend(bloom, 1 + k, head, {
            around: (2 * Math.PI * (i + 0.5 * (layer % 2) + 0.13 * layer)) / n + 0.05 * luck, size: mix(bud, long * (1 + 0.05 * luck), q),
            r: mix(BUD.r - 0.0003 * layer + 0.0007 * (i % 2), 0.0052 - 0.0007 * layer, q), h: 0.0006 * layer, root: (mix(BUD.root - 6 * layer, root + 5 * luck, q)) * RAD,
            turn: mix(-BUD.turn + 5 * layer, turn + 9 * luck, q) * RAD, cup: mix(60, 16 + 13 * layer, q), hug: Math.max(0, 1 - q), roll: mix(0.34, 0.13, q) + 0.05 * luck,
          });
        }
      });
    });
  }

  /**
   * Lays the stem: 0 = hanging, 1 = upright with the head turned towards the player. It leans back first, so that the bud
   * comes to stand above the middle of the pot: there it stops beams (BUD in src/sim/parts/blume.ts). `there` 0…1 is how
   * much of the way to that place it has to have made by now, `reach` the distance of the middle of the bud from the stem.
   */
  private raise(up: number, there: number, reach: number): void {
    const step = STEM / JOINTS;
    const at = new THREE.Vector3(0, SOIL, -0.004);
    const dir = new THREE.Vector3();
    const before = new THREE.Vector3(0, 1, 0);
    const x = new THREE.Vector3(1, 0, 0);
    for (let i = 0; i <= JOINTS; i++) {
      const s = i / JOINTS;
      const fresh = 56 * smooth((s - 0.52) / 0.5) - 28 * Math.sin(Math.PI * Math.min(1, s / 0.72)) ** 2;
      const limp = 166 * smooth((s - 0.34) / 0.52) - 10 * Math.sin(Math.PI * Math.min(1, s / 0.6));
      const a = mix(limp, fresh, up) * RAD;
      // hanging, it leans a little to the side
      const side = 24 * (1 - there) * RAD;
      dir.set(Math.sin(a) * Math.sin(side) + 0.11 * up * Math.sin(2 * Math.PI * s), Math.cos(a), Math.sin(a) * Math.cos(side)).normalize();
      x.applyQuaternion(_q.setFromUnitVectors(before, dir));
      before.copy(dir);
      const f = this.stem[i]!;
      f.o.copy(at);
      f.y.copy(dir);
      f.x.copy(x).addScaledVector(dir, -x.dot(dir)).normalize();
      f.z.crossVectors(f.x, f.y);
      at.addScaledVector(dir, step);
    }
    const end = this.stem[JOINTS]!;
    // Leans the whole plant about its root by what is missing; a rest stays, so that it still sways into its place.
    const foot = this.stem[0]!.o.clone();
    const bud = _p.copy(end.o).addScaledVector(end.y, reach).sub(foot);
    _q.setFromAxisAngle(_n.set(1, 0, 0), 0.95 * there * (Math.atan2(-foot.z, STOP.y - foot.y) - Math.atan2(bud.z, bud.y)));
    for (const f of this.stem) {
      f.o.sub(foot).applyQuaternion(_q).add(foot);
      for (const v of [f.x, f.y, f.z]) v.applyQuaternion(_q);
    }
    this.head.o.copy(end.o).addScaledVector(end.y, -0.001);
    this.head.x.copy(end.x);
    this.head.y.copy(end.y);
    this.head.z.copy(end.z);
  }

  private tube(g: Growth, k: number): void {
    const t = g.parts[k]!;
    for (let i = 0; i < t.count; i++) {
      const f = THREE.MathUtils.clamp(t.x[i]! / t.long, 0, 1) * JOINTS;
      const j = Math.min(JOINTS - 1, Math.floor(f));
      const a = this.stem[j]!, b = this.stem[j + 1]!, q = f - j, y = t.y[i]!, z = t.z[i]!;
      _p.lerpVectors(a.o, b.o, q);
      _n.set(0, 0, 0).addScaledVector(a.x, y * (1 - q)).addScaledVector(a.z, z * (1 - q)).addScaledVector(b.x, y * q).addScaledVector(b.z, z * q);
      _p.add(_n);
      g.put(g.start[k]! + i, _p, _n.normalize());
    }
  }

  /** Golden pollen rises out of the opening blossom. */
  private pollen(): void {
    const { fx, head } = this;
    const at = this.group.localToWorld(head.o.clone().addScaledVector(head.y, 0.012));
    const axis = head.y.clone().transformDirection(this.group.matrixWorld);
    const d = Dice.at(at, 3);
    const v = new THREE.Vector3();
    for (let i = fx.many(170); i > 0; i--) {
      d.cone(axis, 1.3, v).multiplyScalar(d.range(0.04, 0.24));
      v.y += 0.06;
      const r = 0.012 * Math.sqrt(d.next());
      const a = d.next() * 6.28;
      fx.spark({ x: at.x + r * Math.cos(a), y: at.y, z: at.z + r * Math.sin(a) }, {
        velocity: v, delay: d.range(0.1, 1.9), life: d.range(1.4, 3.4), size: d.range(0.0010, 0.0024), color: [34, 20, 6], weight: 0, drag: 2.2, glitter: 0.6,
      });
    }
  }

  /** Light out of the blossom while it opens; a trace of it stays. */
  private shine(): void {
    const t = this.since;
    const up = t < 0 ? 0 : smooth(t / 0.7) * (0.26 + 0.74 * Math.exp(-Math.max(0, t - 0.9) * 1.1));
    // A closed bud that light falls on glows from within, like a hand in front of a torch: red on red, it would otherwise
    // drown in the spot of the laser at the very moment that counts.
    if (this.glow) this.glow.value = 0.04 + 0.06 * up + 0.3 * this.lamp;
    const { head, light } = this;
    this.group.localToWorld(light.position.copy(head.o).addScaledVector(head.y, 0.055).setY(head.o.y + 0.075));
    light.intensity = 0.085 * up;
  }

  /** The butterfly comes in a bow from behind, settles on the rim of the blossom and folds its wings now and then. */
  private visit(): void {
    const { guest, head } = this;
    if (!guest) return;
    const t = this.since - GUEST;
    guest.root.visible = this.since >= 0 && t > 0;
    if (!guest.root.visible) return;
    // towards the upper rim of the blossom
    const rim = new THREE.Vector3(0, 1, 0).addScaledVector(head.y, -head.y.y).normalize();
    const place = (time: number, out: THREE.Vector3): THREE.Vector3 => {
      const q = Math.min(1, time / FLIGHT);
      const far = (1 - smooth(q * 0.98 + 0.02)) ** 1.15;
      const a = 2.3 + 5.2 * (1 - (1 - q) ** 1.6);
      out.copy(head.o).addScaledVector(head.y, 0.0335).addScaledVector(rim, 0.026).addScaledVector(head.x, -0.008);
      const flutter = Math.sin(time * 21) * 0.007 * Math.min(1, far * 5);
      return out.add(_r.set(Math.sin(a) * 0.30 * far, 0.17 * far ** 0.8 + flutter, Math.cos(a) * 0.30 * far - 0.02 * far));
    };
    place(t, guest.root.position);
    const down = smooth((t - FLIGHT + 0.25) / 0.25);
    // Nose where it flies to; once it sits, up along the petal.
    place(t + 0.03, _p).sub(guest.root.position);
    if (_p.lengthSq() < 1e-10) _p.set(0.2, 0.7, -0.4);
    _p.normalize().multiplyScalar(1 - down).addScaledVector(_n.copy(rim).addScaledVector(head.x, -0.4).normalize(), down).normalize();
    _s.set(0, 1, 0).multiplyScalar(1 - down).addScaledVector(head.y, down).normalize();
    _r.crossVectors(_s, _p).normalize();
    _s.crossVectors(_p, _r);
    guest.root.quaternion.setFromRotationMatrix(_m.makeBasis(_r, _s, _p));
    guest.root.scale.setScalar(1.25 * smooth(t / 0.3));
    // twelve beats a second in the air, a slow one every few seconds at rest
    const rest = t - FLIGHT;
    const slow = rest < 0 ? 0 : (rest % 3.4) / 1.9;
    const sitting = 0.42 + 0.72 * (slow < 1 ? Math.sin(Math.PI * slow) ** 2 : 0);
    const beat = mix(0.25 + 0.85 * Math.sin(t * 74), sitting, down);
    guest.wings[0].rotation.z = -beat;
    guest.wings[1].rotation.z = beat;
  }

  override dispose(): void {
    this.light?.release();
    this.green?.mesh.geometry.dispose();
    this.bloom?.mesh.geometry.dispose();
    for (const m of this.made) m.dispose();
    super.dispose();
  }
}
const _f = frame();
