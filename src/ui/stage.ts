import * as THREE from 'three/webgpu';
import { getPart, GRID, MAX_HEIGHT, paramsOf, restHeights, snap, supportHeights, TABLE } from '../sim/index.ts';
import type { LevelDef, Placement, SupportKind } from '../sim/index.ts';
import { corners } from '../game/forecast.ts';
import { FOV } from '../render/camera.ts';
import type { CameraPose, Engine } from '../render/engine.ts';

export { corners };
export interface P3 { x: number; y: number; z: number }
export interface P2 { x: number; y: number; ok: boolean }

const v = new THREE.Vector3();
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const plane = new THREE.Plane();
const UP = new THREE.Vector3(0, 1, 0);
const { clamp } = THREE.MathUtils;

/** Everything the UI needs to know about the camera: world ↔ screen, picking without meshes, poses. */
export class Stage {
  constructor(readonly engine: Engine, readonly canvas: HTMLCanvasElement) {}

  private get rect(): { left: number; top: number; width: number; height: number } {
    return { left: 0, top: 0, width: innerWidth, height: innerHeight };
  }

  /** World point → CSS pixels. */
  project(p: P3): P2 {
    const r = this.rect;
    v.set(p.x, p.y, p.z).project(this.engine.camera);
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height, ok: v.z < 1 };
  }

  toNdc(cx: number, cy: number): [number, number] {
    const r = this.rect;
    return [((cx - r.left) / r.width) * 2 - 1, 1 - ((cy - r.top) / r.height) * 2];
  }

  private aim(cx: number, cy: number): THREE.Ray {
    ray.setFromCamera(ndc.set(...this.toNdc(cx, cy)), this.engine.camera);
    return ray.ray;
  }

  /** Where the pointer hits the horizontal plane at height y. */
  onPlane(cx: number, cy: number, y: number): P3 | null {
    const hit = this.aim(cx, cy).intersectPlane(plane.set(UP, -y), v);
    return hit ? { x: hit.x, y, z: hit.z } : null;
  }

  /**
   * First surface on which something of this kind can stand if its foot is `grab` away from the pointer: table or a
   * support of `others`. The part has to stand there, not the finger: whoever holds a cactus at its top points at the
   * wall behind the box it is meant for. Seats for balls are narrow, so there a grid cell next to it counts as well.
   * `held`: a part from the table, which may have its foot beside its origin.
   */
  ground(cx: number, cy: number, others: Placement[], kind: SupportKind, grab = { x: 0, z: 0 }, held?: Placement): P3 | null {
    const heights = new Set([0]);
    for (const o of others) for (const s of getPart(o.part).supports?.(paramsOf(o)) ?? []) heights.add(Math.round((o.y + s.y) * 1000) / 1000);
    const carries = (x: number, z: number, y: number, list = others) => (held ? restHeights({ ...held, x, z }, list) : supportHeights(x, z, list, kind)).some((s) => Math.abs(s - y) < 1e-6);
    const grooves = others.filter((o) => (getPart(o.part).supports?.(paramsOf(o)) ?? []).some((r) => r.only));
    for (const y of [...heights].sort((a, b) => b - a)) {
      const hit = this.onPlane(cx, cy, y);
      if (!hit) continue;
      const p = { x: hit.x + grab.x, y, z: hit.z + grab.z };
      if (y === 0 || carries(p.x, p.z, y)) return p;
      if (kind !== 'kugeln') continue;
      const cells = [-1, 0, 1].flatMap((i) => [-1, 0, 1].map((j) => ({ x: snap(p.x + i * GRID), y, z: snap(p.z + j * GRID) })))
        .filter((c) => Math.hypot(c.x - p.x, c.z - p.z) < 0.07 && carries(c.x, c.z, y, grooves))
        .sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
      if (cells[0]) return cells[0];
    }
    return null;
  }

  /** Where the line of sight through this pixel meets a side of a block, if it is not the top of one that it meets first; with `tops` that counts too. */
  front(cx: number, cy: number, blocks: Placement[], tops = false): (P3 & { far: number }) | null {
    const { origin: o, direction: d } = this.aim(cx, cy);
    let [far, side] = [Infinity, false];
    for (const p of blocks) {
      const a = (p.yaw * Math.PI) / 180;
      const [cos, sin] = [Math.cos(a), Math.sin(a)];
      const local = (x: number, y: number, z: number) => [x * cos - z * sin, y, x * sin + z * cos];
      const from = local(o.x - p.x, o.y - p.y, o.z - p.z), dir = local(d.x, d.y, d.z);
      for (const { c, h } of getPart(p.part).bounds(paramsOf(p))) {
        let [enter, leave, axis] = [0, Infinity, -1];
        for (let i = 0; i < 3; i++) {
          const [near, back] = [-1, 1].map((s) => (c[i]! + s * h[i]! * (dir[i]! < 0 ? -1 : 1) - from[i]!) / (dir[i]! || 1e-9)) as [number, number];
          if (near > enter) [enter, axis] = [near, i];
          leave = Math.min(leave, back);
        }
        if (enter < leave && enter < far) [far, side] = [enter, axis !== 1];
      }
    }
    return side || (tops && far < Infinity) ? { x: o.x + d.x * far, y: o.y + d.y * far, z: o.z + d.z * far, far } : null;
  }

  /** Metres by which the line of sight through this pixel misses a point. */
  miss(cx: number, cy: number, p: P3): number {
    return this.aim(cx, cy).distanceToPoint(v.set(p.x, p.y, p.z));
  }

  /**
   * Where something hangs in the air above the table if the pointer is past its edge or higher than the horizon: the
   * lowest point of the line of sight over the table, otherwise the closest one. `gap` is how far the line misses it.
   */
  above(cx: number, cy: number): P3 & { gap: number } {
    const { origin: o, direction: d } = this.aim(cx, cy);
    let best = { x: 0, y: 0, z: 0, gap: Infinity };
    let price = Infinity;
    for (let t = 0.2; t < 7; t += 0.02) {
      const [x, y, z] = [o.x + d.x * t, o.y + d.y * t, o.z + d.z * t];
      const at = { x: clamp(x, -TABLE.hx, TABLE.hx), y: clamp(y, 0, MAX_HEIGHT), z: clamp(z, -TABLE.hz, TABLE.hz) };
      const gap = Math.hypot(at.x - x, at.y - y, at.z - z);
      if (gap * 20 + at.y >= price) continue;
      price = gap * 20 + at.y;
      best = { ...at, gap };
    }
    return best;
  }

  /** True if the pointer is roughly above the table (with a margin so that edges are easy to reach). */
  overTable(p: P3 | null, margin = 0.25): boolean {
    return p !== null && Math.abs(p.x) <= TABLE.hx + margin && Math.abs(p.z) <= TABLE.hz + margin;
  }

  /**
   * Part under the pointer, judged by its bounding boxes grown by `slack` pixels. Forgiving counterpart to
   * engine.pick(), which needs an exact hit on the mesh.
   */
  near(cx: number, cy: number, list: Placement[], slack: number): string | null {
    let best: string | null = null;
    let depth = Infinity;
    for (const p of list) {
      const pts = corners(p).map((c) => this.project(c));
      if (pts.some((q) => !q.ok)) continue;
      const hull = convex(pts);
      if (!inside(hull, cx, cy, slack)) continue;
      const d = this.engine.camera.position.distanceTo(v.set(p.x, p.y, p.z));
      if (d < depth) {
        depth = d;
        best = p.id;
      }
    }
    return best;
  }

  /**
   * Of the parts that are hard to hit (a fuse, a domino), the one closest to the pointer, not further than `slack`
   * pixels from its outline.
   */
  thin(cx: number, cy: number, list: Placement[], slack: number): { id: string; gap: number } | null {
    let best: { id: string; gap: number } | null = null;
    for (const p of list) {
      const pts = corners(p).map((c) => this.project(c));
      if (pts.some((q) => !q.ok)) continue;
      // Every box by itself: the outline around all boxes of a curve would be wide.
      for (let i = 0; i < pts.length; i += 8) {
        const hull = convex(pts.slice(i, i + 8));
        const { area, length } = size(hull);
        if (area / Math.max(1, length) > THIN) continue;
        const gap = distance(hull, cx, cy);
        if (gap <= slack && (!best || gap < best.gap)) best = { id: p.id, gap };
      }
    }
    return best;
  }

  /**
   * The first thing straight below a point: a part, or the table (id null). Judged by the bounding boxes; `but` itself
   * does not count.
   */
  below(p: P3, list: Placement[], but: string): { y: number; id: string | null } {
    let best: { y: number; id: string | null } = { y: 0, id: null };
    for (const o of list) {
      if (o.id === but) continue;
      const a = (o.yaw * Math.PI) / 180;
      const [dx, dz] = [p.x - o.x, p.z - o.z];
      const [x, z] = [dx * Math.cos(a) - dz * Math.sin(a), dx * Math.sin(a) + dz * Math.cos(a)];
      for (const b of getPart(o.part).bounds(paramsOf(o))) {
        const top = o.y + b.c[1] + b.h[1];
        if (Math.abs(x - b.c[0]) <= b.h[0] && Math.abs(z - b.c[2]) <= b.h[2] && top <= p.y + 0.02 && top > best.y) best = { y: top, id: o.id };
      }
    }
    return best;
  }

  /** Screen rectangle that contains a placement. */
  screenBox(p: Placement): { x0: number; y0: number; x1: number; y1: number } {
    const pts = corners(p).map((c) => this.project(c));
    return {
      x0: Math.min(...pts.map((q) => q.x)), x1: Math.max(...pts.map((q) => q.x)),
      y0: Math.min(...pts.map((q) => q.y)), y1: Math.max(...pts.map((q) => q.y)),
    };
  }

  /** Nothing of the part is cut off by the edge of the window or lies under one of these pieces of the interface. */
  uncovered(p: Placement, covers: readonly Cover[]): boolean {
    const b = this.screenBox(p);
    return corners(p).every((c) => this.project(c).ok) && b.x0 > 0 && b.y0 > 0 && b.x1 < innerWidth && b.y1 < innerHeight
      && !covers.some((c) => b.x1 > c.left && b.x0 < c.right && b.y1 > c.top && b.y0 < c.bottom);
  }

  /** Axis-aligned grid direction that points most "right"/"up" on screen; keys follow what the player sees. */
  screenAxes(): { right: [number, number]; up: [number, number] } {
    v.set(1, 0, 0).applyQuaternion(this.engine.camera.quaternion);
    const right: [number, number] = Math.abs(v.x) >= Math.abs(v.z) ? [Math.sign(v.x) || 1, 0] : [0, Math.sign(v.z)];
    return { right, up: [right[1], -right[0]] };
  }

  pose(): CameraPose {
    return this.engine.controls.pose();
  }
}

export const DEFAULT_VIEW: CameraPose = { target: [0, 0.12, 0], azimuth: 14, polar: 58, distance: 2.5 };
type Room = { x0: number; x1: number; y: number; z0: number; z1: number };
/** The room every view is composed for first. */
const ROOM: Room = { x0: -2.2, x1: 2.2, y: 1.65, z0: -0.85, z1: 2.3 };
/**
 * Where the camera may really be; beyond that the walls push it in, see CameraRig.reach. A copy of `cameraBounds` in env.json,
 * so that views can be computed without an engine; tests/kamera.test.ts compares the two.
 */
export const ROOMS: Record<LevelDef['world'], Room> = {
  werkstatt: { x0: -2.4, x1: 2.2, y: 1.6, z0: -0.9, z1: 2.75 },
  dachboden: { x0: -2.55, x1: 2.55, y: 1.55, z0: -0.9, z1: 2.45 },
  kueche: { x0: -2.35, x1: 2.35, y: 1.6, z0: -0.9, z1: 2.6 },
  labor: { x0: -2.35, x1: 2.25, y: 1.45, z0: -0.9, z1: 2.8 },
  sternwarte: { x0: -2.35, x1: 2.35, y: 1.95, z0: -0.9, z1: 2.75 },
};
const COMPOSED = 1.65;
const NICE = Math.tan((29 * Math.PI) / 180);
/** So much has to speak against a view: part of the machine is cut off by the edge or lies under the interface; see homePose(). */
const CLEARLY = 2.3;
/** And if the machine gets smaller in the picture by a tenth, a tenth of this has to be gained. */
const WORTH = 20;
/** So much wider than NICE the lens may get when a wall stops the camera (LENS.most of CameraRig leaves a little more). */
const WIDEN = 1.3;

/** Part of the window that something lies on, in CSS pixels. */
export interface Cover { left: number; top: number; right: number; bottom: number; /** Folds away at the first touch. */ passing?: boolean }

/** Where the player looks from when the interface covers nothing. */
const seatOf = ({ azimuth, polar, distance, target }: CameraPose): CameraPose => ({ azimuth, polar, distance, target: [target[0], target[1] - 0.05, target[2]] });
/** The hints cover more than this part of the window both ways, the bars and the shelf do not. */
const SLIP = 0.18;
/** The last few answers: opening and closing the hints asks for the same three again and again. */
const known = new Map<string, CameraPose>();

/**
 * Where the player sits: the view the level asks for, moved just so far that nothing needed for playing lies under a
 * slip, a bar or the shelf. On narrow windows the room is too small to step back far enough, so there the nearest view
 * of all is taken, if necessary from the short side of the table. If something important is hidden behind a tall part
 * then, and turning a little or looking down a little more steeply brings it out, that is done as well.
 */
export function homePose(level: Pick<LevelDef, 'camera'> & Partial<Pick<LevelDef, 'world' | 'fixed' | 'solution' | 'goal'>>, covers: Cover[]): CameraPose {
  const aspect = innerWidth / innerHeight;
  const own = aspect < 1.1 ? level.camera?.upright : undefined;
  const c = { ...(level.camera ?? DEFAULT_VIEW), ...own };
  const parts = [...(level.fixed ?? []), ...(level.solution ?? []).map((p) => ({ ...p, id: '' }))];
  const key = JSON.stringify([c, innerWidth, innerHeight, covers, parts, level.world]);
  const before = known.get(key);
  if (before) return before;

  const all: P3[] = parts.flatMap((p) => samples(p));
  if (!parts.length) for (const x of [-1, -0.5, 0, 0.5, 1]) for (const z of [-1, 0, 1]) all.push({ x: x * TABLE.hx * 0.94, y: 0, z: z * TABLE.hz * 0.94 });
  // Where the missing parts belong: a spot under the shelf could not be reached at all.
  const free: P3[] = (level.solution ?? []).flatMap((q) => [-0.05, 0, 0.05].map((d) => ({ x: q.x, y: q.y, z: q.z + d })));
  const see = outermost(all);
  const span = (axis: 'x' | 'z') => {
    const v = see.map((q) => q[axis]);
    return (Math.min(...v) + Math.max(...v)) / 2;
  };

  const rad = Math.PI / 180;
  const wide = aspect >= 1.6;
  // Same rule as CameraRig.place: a narrow window gets a wider lens, up to NICE, and beyond that the camera stands
  // further away than the pose says. `distance` is the real one here. tools/ui-test.ts notices when the two drift apart.
  const lens = Math.tan((FOV / 2) * rad) * Math.max(1, COMPOSED / aspect);
  const ty = Math.min(lens, NICE);
  const tx = ty * aspect;
  const further = lens / ty;
  let room = ROOM;
  const areas = covers.map((r) => ({ passing: r.passing === true, x0: (2 * r.left) / innerWidth - 1, x1: (2 * r.right) / innerWidth - 1, y0: 1 - (2 * r.bottom) / innerHeight, y1: 1 - (2 * r.top) / innerHeight }));

  /** Beside an open slip of paper there is room only further to the side, and further back than the walls allow. */
  const slip = covers.some((r) => !r.passing && Math.min((r.right - r.left) / innerWidth, (r.bottom - r.top) / innerHeight) > SLIP);
  const roomy = own !== undefined || (slip && aspect < COMPOSED); // a wide window keeps its lens

  /**
   * How much of the distance the walls leave. Along the table there is always room, but whoever is to look from the front in
   * an upright window soon stands with the back to the wall; there the lens gets wider instead (CameraRig.natural).
   */
  const reach = (t: readonly [number, number, number], azimuth: number, polar: number, distance: number, always = false) => {
    if (!roomy && !always) return 1;
    const dir = [Math.sin(azimuth * rad) * Math.sin(polar * rad), Math.cos(polar * rad), Math.cos(azimuth * rad) * Math.sin(polar * rad)];
    const most = [dir[0]! > 0 ? room.x1 : room.x0, room.y, dir[2]! > 0 ? room.z1 : room.z0];
    return dir.reduce((least, d, i) => (Math.abs(d) < 1e-5 ? least : Math.min(least, (most[i]! - t[i]!) / d / distance)), 1);
  };

  let best = seatOf(c);
  let least = Infinity;
  /** How wide the machine was in the last view that against() has looked at; 2 is the whole window. */
  let broad = 0;
  /** The last word on a view that is better than all before. */
  let fine: (pose: CameraPose) => boolean = () => true;
  /**
   * What speaks against a view if the camera only gets `left` of the way and the lens is `wider`; from `limit` on it does not
   * matter. `first`: what it costs that anything at all lies under the interface, be it a single point. `edge`: the points
   * that must not leave the picture; `see` is quicker, but misses a little of what is right before the camera.
   */
  const against = (pose: CameraPose, distance: number, left: number, wider: number, { extra = 0, limit = Infinity, first = 0, edge = all } = {}): number => {
    const [sa, ca, sp, cp] = [Math.sin(pose.azimuth * rad), Math.cos(pose.azimuth * rad), Math.sin(pose.polar * rad), Math.cos(pose.polar * rad)];
    const d = left * distance;
    const [ex, ey, ez] = [pose.target[0] + sa * sp * d, pose.target[1] + cp * d, pose.target[2] + ca * sp * d];
    const place = (q: P3): [number, number] | null => {
      const [dx, dy, dz] = [q.x - ex, q.y - ey, q.z - ez];
      const real = -(dx * sa * sp + dy * cp + dz * ca * sp), depth = real * wider;
      return real < 0.2 ? null : [(dx * ca - dz * sa) / (depth * tx), (-dx * sa * cp + dy * sp - dz * ca * cp) / (depth * ty)];
    };
    let over = 0;
    let [low, high, west, east] = [1, -1, 1, -1];
    for (const q of edge) {
      const at = place(q);
      over = Math.max(over, at ? Math.max(Math.abs(at[0]) - 0.95, Math.abs(at[1]) - 0.95) : 9);
      if (!at) break;
      low = Math.min(low, at[1]);
      high = Math.max(high, at[1]);
      west = Math.min(west, at[0]);
      east = Math.max(east, at[0]);
    }
    broad = east - west;
    // Not hanging at the upper or lower edge
    let cost = extra + over * 40 + Math.abs(low + high) * (wide ? 0.2 : 0.8);
    if (cost >= limit) return cost;
    const under = (q: P3, lasting?: unknown) => {
      const at = place(q);
      return !!at && areas.some((a) => !(lasting === true && a.passing) && at[0] > a.x0 && at[0] < a.x1 && at[1] > a.y0 && at[1] < a.y1);
    };
    cost += 6 * free.filter(under).length;
    if (cost >= limit) return cost;
    // Rather below the slip, which the first touch folds away, than below something that stays.
    for (const [weight, lasting] of [[25, false], [60, true]] as const) {
      const before = cost;
      let n = 0;
      for (const q of all) {
        if (!under(q, lasting)) continue;
        cost = before + first + (weight * ++n) / all.length;
        if (cost >= limit) return cost;
      }
      if (!n) break;
    }
    return cost;
  };
  const rate = (pose: CameraPose, distance: number, extra: number) => {
    if (extra >= least) return;
    const left = reach(pose.target, pose.azimuth, pose.polar, distance);
    const cost = against(pose, distance, left, 1 / left, { extra, limit: least, first: 1, edge: see });
    const next = { ...pose, distance: distance / further };
    if (cost >= least || !fine(next)) return;
    least = cost;
    best = next;
  };
  const inside = (t: readonly [number, number, number], azimuth: number, polar: number, distance: number) => {
    const left = reach(t, azimuth, polar, distance), d = distance * left;
    const flat = Math.sin(polar * rad) * d;
    const [x, y, z] = [t[0] + Math.sin(azimuth * rad) * flat, t[1] + Math.cos(polar * rad) * d, t[2] + Math.cos(azimuth * rad) * flat];
    if (roomy) return Math.abs(t[0]) <= 1.3 && Math.abs(t[2]) <= 0.7 && left * WIDEN >= 1;
    return Math.abs(t[0]) <= 1.3 && Math.abs(t[2]) <= 0.7 && x >= room.x0 && x <= room.x1 && y <= room.y && z >= room.z0 && z <= room.z1;
  };

  // A narrow window looks at the middle of the machine, a wide one there where the level looks.
  const start: [number, number, number] = wide ? best.target : [span('x'), 0.05, span('z')];
  const side = c.azimuth >= 0 ? 1 : -1;
  // Only upright windows look along the table; a tablet held sideways keeps the front of the room.
  const azimuths = wide ? [0, -8, 8, -16, 16].map((d) => c.azimuth + d) : own ? [c.azimuth] : [c.azimuth, c.azimuth * 0.5, ...(aspect < 1.1 ? [62, 78, 90].map((d) => side * d) : [])];
  // Some levels ask for a view from so far up that the ceiling is in the way.
  const polars = wide ? [0, 4, 8, 12, 16, 20, -4, -8, -12, -16].map((d) => c.polar + d) : [38, 42, 46, 50, 54, 58, 62, 66];
  const near = wide ? c.distance * 0.95 : 1.3;
  const step = wide ? c.distance * 0.05 : 0.1;
  const far = wide ? c.distance * (slip ? 1.9 : 1.45) : 4;
  const steps = (from: number, to: number, by: number) => Array.from({ length: Math.floor((to - from) / by + 1.001) }, (_, i) => from + i * by);
  // The target moves on the table: away from the player or towards them (`up`), and sideways.
  const look = (azs: number[], pols: number[], dists: number[], ups: number[], sides: number[]) => {
    for (const azimuth of azs) for (const polar of pols) for (const distance of dists) for (const up of ups) for (const across of sides) {
      const [sa, ca] = [Math.sin(azimuth * rad), Math.cos(azimuth * rad)];
      const target: [number, number, number] = [start[0] + sa * up + ca * across, start[1], start[2] + ca * up - sa * across];
      if (!inside(target, azimuth, polar, distance)) continue;
      const extra = wide
        ? (Math.abs(distance / c.distance - 1) + Math.abs(up) + Math.abs(across)) * 0.8 + Math.abs(polar - c.polar) * 0.02 + Math.abs(azimuth - c.azimuth) * 0.015
        : distance * 0.5 + Math.abs(across) * 0.3 + Math.abs(polar - c.polar) * 0.012 + Math.abs(azimuth - c.azimuth) * 0.006;
      const before = least;
      rate({ target, azimuth, polar, distance }, distance, extra);
      if (least < before) found = { azimuth, polar, distance, up, across };
    }
  };
  let found: { azimuth: number; polar: number; distance: number; up: number; across: number } | null = null as never;
  const upright = aspect < 1.1;
  const veiled = secrets(level, upright);
  const search = (walls: Room): CameraPose => {
    [room, best, least, found, fine] = [walls, seatOf(c), Infinity, null, () => true];
    // Coarse first, then finer around the best: the whole grid would take a fifth of a second, too long to open a slip.
    look(azimuths, polars, steps(near, far, step * 2), steps(-0.6, 0.61, 0.2), slip ? [0, -0.24, 0.24, -0.48, 0.48, -0.72, 0.72] : [0, -0.24, 0.24]);
    if (found) {
      const { azimuth, polar, distance, up, across } = found;
      look([azimuth], [polar - 4, polar, polar + 4], steps(Math.max(near, distance - 2 * step), distance + 2 * step, step), steps(up - 0.2, up + 0.21, 0.1), [across - 0.12, across, across + 0.12]);
    }
    const hidden = veiled && ((pose: CameraPose, quick = false) => veiled(pose, further * reach(pose.target, pose.azimuth, pose.polar, pose.distance * further), quick));
    if (found && hidden) {
      const { azimuth, polar, distance, up, across } = found;
      const [first, most, secret] = [best, least + 1, hidden(best)]; // a single point below a slip costs more
      if (secret.much) {
        const front = (a: number) => Math.abs(((a % 360) + 540) % 360 - 180);
        const around = (mid: number, by: number, n: number) => Array.from({ length: 2 * n + 1 }, (_, i) => mid + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * by); // from the middle outwards
        const dists = steps(Math.max(near, distance - 2 * step), distance + (upright ? 6 : 2) * step, step);
        let [price, wanted, sum, tries] = [Infinity, first, 0, 0];
        fine = (pose) => {
          if (--tries < 0) return false; // hardly this direction
          const now = hidden(pose, true);
          if (now.much || now.sum > secret.sum * 0.6) return false;
          sum = now.sum;
          return true;
        };
        for (const { turn, down, way } of upright ? AWAY : AWAY.filter((q) => Math.abs(q.turn) <= 20)) {
          if (way >= price) break;
          if (polar - down < 38 || front(azimuth + turn) > Math.max(90, front(azimuth))) continue;
          [best, least, tries] = [first, most, 12]; // not at the price of something under a slip, under the shelf or outside
          look([azimuth + turn], [polar - down], dists, around(up, 0.1, 2), around(across, 0.12, 1));
          const cost = way + sum * 0.2 + Math.max(0, best.distance / first.distance - 1);
          if (best !== first && cost < price) [price, wanted] = [cost, best];
        }
        best = wanted;
      }
    }
    return best;
  };
  /** What speaks against a view in the room with these walls: they push the camera in, and only a narrow window makes up for it. */
  const within = (walls: Room, pose: CameraPose): number => {
    room = walls;
    const distance = pose.distance * further, left = reach(pose.target, pose.azimuth, pose.polar, distance, true);
    return against(pose, distance, left, aspect < COMPOSED ? Math.min(1 / left, MOST / ty) : 1);
  };
  const real = level.world ? ROOMS[level.world] : ROOM;
  let view = search(ROOM);
  // The views have been looked at level by level. One composed for these walls takes over only where it is clearly better and
  // worth a smaller picture, and at the start only if it is the walls that spoil the first one.
  const flaws = within(real, view), size = broad;
  if (flaws > CLEARLY + (slip ? 0 : within(ROOM, view))) {
    const other = search(real), rest = within(real, other);
    // From the short side of the table everything is narrower; that says nothing about how large it is.
    const smaller = Math.abs(other.azimuth - view.azimuth) > 40 ? 0 : 1 - broad / size;
    // Seen from much further down, what lies in front covers what stands behind: in level 55 the beam seemed to hit the robot.
    const flat = wide && !slip && other.polar - view.polar > 10;
    if (!flat && rest < Math.min(flaws - CLEARLY, flaws / 2) && flaws - rest > WORTH * smaller) view = other;
  }
  if (known.size > 5) known.delete(known.keys().next().value!);
  known.set(key, view);
  return view;
}

/**
 * Degrees by which the opening view may turn, and look down more steeply, to bring out what is hidden; the smallest change
 * first. More than 20 only in upright windows, where nobody has composed the view.
 */
const AWAY = [0, 4, -4, 8, -8, 12, -12, 16, -16, 20, -20, 24, -24, 30, -30, 36, -36]
  .flatMap((turn) => [0, 4, 8, 12, 16, 20].map((down) => ({ turn, down, way: Math.abs(turn) * 0.02 + down * 0.02 }))).sort((a, b) => a.way - b.way);

/**
 * How much of what the player needs to see is hidden behind a fixed part: the goals, the places of the missing parts, and
 * `upright`, where nobody has composed the view, also what starts or switches something. `much`: one of them is as good as
 * invisible; with `quick` nothing else is looked at then.
 */
function secrets(level: Partial<Pick<LevelDef, 'fixed' | 'solution' | 'goal'>>, upright: boolean): ((c: CameraPose, further: number, quick?: boolean) => { much: boolean; sum: number }) | null {
  const { fixed = [], solution = [], goal = [] } = level;
  const pieces = [
    ...fixed.flatMap((p) => {
      const aim = goal.some((g) => g.part === p.id);
      return aim || (upright && ACTIVE.has(getPart(p.part).category)) ? [{ p, most: aim ? 0.6 : 0.9, weight: aim ? 3 : 1 }] : [];
    }),
    ...solution.map((q) => ({ p: { ...q, id: '' }, most: 0.6, weight: 2 })),
  ].map((q) => ({ ...q, points: samples(q.p), share: 0 }));
  if (!pieces.length) return null;
  const walls = fixed.filter((p) => p.part !== 'ballon').map((p) => ({ p, from: solid(p) }));
  return (c, further, quick = false) => {
    const [a, b, d] = [(c.azimuth * Math.PI) / 180, (c.polar * Math.PI) / 180, c.distance * further];
    const eye: P3 = { x: c.target[0] + Math.sin(a) * Math.sin(b) * d, y: c.target[1] + Math.cos(b) * d, z: c.target[2] + Math.cos(a) * Math.sin(b) * d };
    const tests = walls.map(({ p, from }) => ({ p, hides: from(eye) }));
    let [much, sum] = [false, 0];
    for (const q of pieces) {
      q.share = q.points.filter((at) => tests.some((t) => t.p !== q.p && t.hides(at))).length / q.points.length;
      much ||= q.share > q.most;
      if (much && quick) break;
      sum += q.weight * Math.max(0, q.share - 0.4);
    }
    // What is hidden now is probably hidden next time as well: first in line.
    pieces.sort((x, y) => y.share - x.share);
    return { much, sum };
  };
}
const ACTIVE = new Set(['kugeln', 'strom', 'licht', 'feuer']);

/** Says, for a place to look from, whether the part stands before a point. What the point lies on or in does not count. */
function solid(p: Placement): (eye: P3) => (at: P3) => boolean {
  const own = 0.03;
  const a = (p.yaw * Math.PI) / 180;
  const [cos, sin] = [Math.cos(a), Math.sin(a)];
  // The horn of a gramophone is a funnel, its box is mostly air.
  const boxes = getPart(p.part).bounds(paramsOf(p)).map(({ c, h }, i) => ({ c, h: p.part === 'grammophon' && i === 1 ? h.map((v) => v * 0.65) : h }));
  const low = [0, 1, 2].map((i) => Math.min(...boxes.map(({ c, h }) => c[i]! - h[i]!)));
  const high = [0, 1, 2].map((i) => Math.max(...boxes.map(({ c, h }) => c[i]! + h[i]!)));
  const all = { c: low.map((v, i) => (v + high[i]!) / 2), h: low.map((v, i) => (high[i]! - v) / 2) };
  const local = (q: P3): [number, number, number] => {
    const [dx, dz] = [q.x - p.x, q.z - p.z];
    return [dx * cos - dz * sin, q.y - p.y, dx * sin + dz * cos];
  };
  return (eye) => {
    const from = local(eye);
    return (at) => {
      const to = local(at);
      const through = ({ c, h }: { c: readonly number[]; h: readonly number[] }): boolean => {
        let [t0, t1] = [0, 1];
        for (let i = 0; i < 3 && t0 < t1; i++) {
          const d = to[i]! - from[i]! || 1e-9;
          const [n, f] = [(c[i]! - h[i]! - from[i]!) / d, (c[i]! + h[i]! - from[i]!) / d];
          t0 = Math.max(t0, Math.min(n, f));
          t1 = Math.min(t1, Math.max(n, f));
        }
        return t0 < t1;
      };
      return through(all) && !to.every((v, i) => v >= low[i]! - own && v <= high[i]! + own) && boxes.some(through);
    };
  };
}
/** True if a part stands between `eye` and `at`. What `at` itself lies on or in does not count. */
export const blocked = (eye: P3, at: P3, parts: readonly Placement[]): boolean => parts.some((p) => solid(p)(eye)(at));

/** The largest part of the window that a card leaves free. */
export function beside(card: Cover): Cover {
  const all = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
  const size = (c: Cover) => Math.max(0, c.right - c.left) * Math.max(0, c.bottom - c.top);
  return [{ ...all, right: card.left }, { ...all, left: card.right }, { ...all, bottom: card.top }, { ...all, top: card.bottom }].reduce((a, b) => (size(b) > size(a) ? b : a));
}

/** Widest lens of a narrow window; see CameraRig.natural. */
const MOST = Math.tan((37 * Math.PI) / 180);

/**
 * The calmest way to bring all of `pts` into the `free` part of the window: the camera keeps its distance and its
 * direction and only moves along the table, just as far as it has to. If something stands in front of them or the table
 * ends too early, it turns as little as possible, and it comes closer only if that does not help either.
 */
export function shiftPose(pts: readonly P3[], from: CameraPose, free: Cover, parts: readonly Placement[]): CameraPose {
  // Balls hide next to nothing, and after a run they are somewhere else.
  const walls = parts.filter((p) => getPart(p.part).category !== 'kugeln');
  const rad = Math.PI / 180;
  const aspect = innerWidth / innerHeight;
  // As in homePose().
  const narrow = Math.max(1, COMPOSED / aspect);
  const lens = Math.tan((FOV / 2) * rad) * narrow;
  const further = lens / Math.min(lens, NICE);
  const area = { x0: (2 * free.left) / innerWidth - 1, x1: (2 * free.right) / innerWidth - 1, y0: 1 - (2 * free.bottom) / innerHeight, y1: 1 - (2 * free.top) / innerHeight };
  const mean = (l: number[]) => (Math.min(...l) + Math.max(...l)) / 2;
  const mid: P3 = { x: mean(pts.map((q) => q.x)), y: mean(pts.map((q) => q.y)), z: mean(pts.map((q) => q.z)) };

  const attempt = (azimuth: number, polar: number, distance: number, height: number) => {
    const [sa, ca, sp, cp] = [Math.sin(azimuth * rad), Math.cos(azimuth * rad), Math.sin(polar * rad), Math.cos(polar * rad)];
    const t: [number, number, number] = [from.target[0], height, from.target[2]];
    // The walls push the camera towards the target, a narrow window makes up for it with a wider lens.
    const look = () => {
      let reach = distance * further;
      if (sa) reach = Math.min(reach, ((sa > 0 ? ROOM.x1 : ROOM.x0) - t[0]) / (sa * sp));
      reach = Math.min(reach, (ROOM.y - t[1]) / cp, ((ca > 0 ? ROOM.z1 : ROOM.z0) - t[2]) / (ca * sp || 1e-6));
      const ty = narrow === 1 ? lens : Math.min(MOST, (lens * distance) / reach);
      const eye: P3 = { x: t[0] + sa * sp * reach, y: t[1] + cp * reach, z: t[2] + ca * sp * reach };
      let nearest = Infinity;
      const at = pts.map((q) => {
        const [dx, dy, dz] = [q.x - eye.x, q.y - eye.y, q.z - eye.z];
        const real = -(dx * sa * sp + dy * cp + dz * ca * sp);
        nearest = Math.min(nearest, real);
        const depth = Math.max(0.1, real);
        return [(dx * ca - dz * sa) / (depth * ty * aspect), (-dx * sa * cp + dy * sp - dz * ca * cp) / (depth * ty)] as const;
      });
      const [xs, ys] = [at.map((q) => q[0]), at.map((q) => q[1])];
      return { nearest, ty, eye, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
    };
    // How far the picture has to move so that [a, b] lies between c and d, with some air around it.
    const move = (a: number, b: number, c: number, d: number) => {
      const air = Math.max(0, Math.min(0.14, (d - c - (b - a)) / 2));
      return a < c + air ? c + air - a : b > d - air ? d - air - b : 0;
    };
    for (let i = 0; i < 6; i++) {
      const p = look();
      const depth = Math.hypot(mid.x - p.eye.x, mid.y - p.eye.y, mid.z - p.eye.z) * p.ty;
      const across = -move(p.x0, p.x1, area.x0, area.x1) * depth * aspect;
      const back = (move(p.y0, p.y1, area.y0, area.y1) * depth) / Math.max(0.35, cp);
      t[0] = clamp(t[0] + ca * across + sa * back, -TABLE.hx, TABLE.hx);
      t[2] = clamp(t[2] - sa * across + ca * back, -TABLE.hz, TABLE.hz);
    }
    const p = look();
    const over = p.nearest < 0.2 ? 9 : Math.max(0, area.x0 + 0.04 - p.x0, p.x1 - area.x1 + 0.04, area.y0 + 0.04 - p.y0, p.y1 - area.y1 + 0.04);
    return { target: t, over, hidden: blocked(p.eye, mid, walls), way: Math.hypot(t[0] - from.target[0], t[2] - from.target[2]) };
  };

  // What floats as high as the camera only comes into the picture if that rises as well.
  const above = clamp(mid.y - 0.25, 0, 0.95);
  const heights = above > from.target[1] ? [from.target[1], above] : [from.target[1]];
  let best = from;
  let least = Infinity;
  for (const height of heights) for (const closer of [1, 0.85, 0.7, 0.55]) for (const turn of [0, 12, -12, 24, -24, 36, -36, 50, -50, 65, -65, 80, -80]) for (const up of [0, 8, -8, 16, 24, 32]) {
    const extra = (1 - closer) * 6 + Math.abs(turn) * 0.02 + Math.abs(up) * 0.02 + height - heights[0]!;
    if (extra >= least) continue;
    const pose = { azimuth: from.azimuth + turn, polar: clamp(from.polar - up, 20, 78), distance: from.distance * closer };
    const a = attempt(pose.azimuth, pose.polar, pose.distance, height);
    const cost = extra + a.over * 40 + a.way * 0.2 + (a.hidden ? 3 : 0);
    if (cost >= least) continue;
    least = cost;
    best = { target: a.target, ...pose };
  }
  return best;
}

/**
 * The same for `pts`, and `also` stays in the picture if it costs nothing but going a little farther. For that, everything
 * may come closer to the edge (`wide`).
 */
export function shiftWith(pts: readonly P3[], also: readonly P3[], from: CameraPose, free: Cover, wide: Cover, parts: readonly Placement[]): CameraPose {
  if (also.length) for (const area of [free, wide]) {
    const both = shiftPose([...pts, ...also], from, area, parts);
    if (both.azimuth === from.azimuth && both.polar === from.polar && both.distance === from.distance) return both;
  }
  return shiftPose(pts, from, free, parts);
}

/** After the win: the goal lies beside the card. */
export const showPose = (goal: Placement, from: CameraPose, free: Cover, parts: readonly Placement[]): CameraPose => shiftPose(corners(goal), from, free, parts);

/** Widest lens of the camera from above. */
const WIDEST = Math.tan((45.5 * Math.PI) / 180);

/** Where a point lies in the picture, and how far from the camera. */
type Edge = [at: number, depth: number];

/**
 * Almost straight down on the machine, as large as fits into the `free` part of the window. High towers reach close to a
 * low `ceiling`, where nothing shows them whole; then what counts is where things stand.
 */
export function topPose(parts: Placement[], free: Cover, ceiling: number): CameraPose {
  const all: P3[] = parts.flatMap((p) => samples(p));
  if (!all.length) for (const x of [-1, 1]) for (const z of [-1, 1]) all.push({ x: x * TABLE.hx, y: 0, z: z * TABLE.hz });
  const from = (top: number) => fromAbove(outermost(all.map((q) => ({ ...q, y: Math.min(q.y, top) }))), free, ceiling);
  let best = from(Infinity);
  for (const top of [0.6, 0.35, 0.1]) if (best.over > 0) best = from(top);
  const { over: _, ...pose } = best;
  return pose;
}

function fromAbove(pts: P3[], free: Cover, ceiling: number): CameraPose & { over: number } {
  const aspect = innerWidth / innerHeight;
  // Upright windows look along the table.
  const pose: CameraPose = { target: [0, 0, 0], azimuth: aspect < 1 ? 90 : 0, polar: 12, distance: 1 };
  const [a, p] = [(pose.azimuth * Math.PI) / 180, (pose.polar * Math.PI) / 180];
  const [right, up, back] = [
    [Math.cos(a), 0, -Math.sin(a)], [-Math.cos(p) * Math.sin(a), Math.sin(p), -Math.cos(p) * Math.cos(a)], [Math.sin(p) * Math.sin(a), Math.cos(p), Math.sin(p) * Math.cos(a)],
  ] as const;
  const wide = Math.tan((FOV * Math.PI) / 360) * Math.max(1, COMPOSED / aspect);
  const area = { x0: (2 * free.left) / innerWidth - 1, x1: (2 * free.right) / innerWidth - 1, y0: 1 - (2 * free.bottom) / innerHeight, y1: 1 - (2 * free.top) / innerHeight };
  let best = { ...pose, over: Infinity };
  for (let distance = 0.9; ; distance += 0.1) {
    const reach = Math.min(distance * Math.max(1, wide / NICE), ceiling / Math.cos(p));
    const ty = Math.min((wide * distance) / reach, WIDEST);
    const at: P3 = { x: 0, y: 0, z: 0 };
    for (let i = 0; i < 12; i++) {
      // The outermost point on each side, and how far the camera has to move until it sits on the edge of the area.
      const [x0, x1, y0, y1] = [[Infinity, 1], [-Infinity, 1], [Infinity, 1], [-Infinity, 1]] as [number, number][] as [Edge, Edge, Edge, Edge];
      for (const q of pts) {
        const d = [q.x - at.x, q.y - at.y, q.z - at.z] as const;
        const depth = Math.max(0.2, reach - (d[0] * back[0] + d[1] * back[1] + d[2] * back[2]));
        const x = (d[0] * right[0] + d[2] * right[2]) / (depth * ty * aspect);
        const y = (d[0] * up[0] + d[1] * up[1] + d[2] * up[2]) / (depth * ty);
        if (x < x0[0]) [x0[0], x0[1]] = [x, depth];
        if (x > x1[0]) [x1[0], x1[1]] = [x, depth];
        if (y < y0[0]) [y0[0], y0[1]] = [y, depth];
        if (y > y1[0]) [y1[0], y1[1]] = [y, depth];
      }
      const over = Math.max(area.x0 - x0[0], x1[0] - area.x1, area.y0 - y0[0], y1[0] - area.y1);
      if (over < best.over) best = { ...pose, target: [at.x, at.y, at.z], distance, over };
      if (over <= 0) break;
      // Equal room on both sides: near points run away faster than far ones.
      const sx = ((x0[0] - area.x0 + x1[0] - area.x1) * ty * aspect) / (1 / x0[1] + 1 / x1[1]);
      const sy = ((y0[0] - area.y0 + y1[0] - area.y1) * ty) / (1 / y0[1] + 1 / y1[1]);
      at.x = clamp(at.x + right[0] * sx + (up[0] * sy) / Math.cos(p), -TABLE.hx, TABLE.hx);
      at.z = clamp(at.z + right[2] * sx + (up[2] * sy) / Math.cos(p), -TABLE.hz, TABLE.hz);
    }
    if (best.over <= 0 || (wide * distance) / reach >= WIDEST) return best;
  }
}

/** Points spread over a part, enough to tell how much of it is covered. */
export function samples(p: Placement): P3[] {
  const a = (p.yaw * Math.PI) / 180;
  const [cos, sin] = [Math.cos(a), Math.sin(a)];
  const steps = (h: number) => (h > 0.12 ? [-1, -0.5, 0, 0.5, 1] : h > 0.03 ? [-1, 0, 1] : [0]);
  return getPart(p.part).bounds(paramsOf(p)).flatMap((b) => steps(b.h[0]).flatMap((i) => steps(b.h[2]).flatMap((k) => [-1, 1].map((j) => {
    const x = b.c[0] + i * b.h[0];
    const z = b.c[2] + k * b.h[2];
    return { x: p.x + x * cos + z * sin, y: p.y + b.c[1] + j * b.h[1], z: p.z - x * sin + z * cos };
  }))));
}

/** The few points that matter for "does everything fit into the picture": the farthest in 26 directions. */
function outermost(pts: P3[]): P3[] {
  const out = new Set<P3>();
  for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) {
    out.add(pts.reduce((a, b) => ((b.x - a.x) * x + (b.y - a.y) * y + (b.z - a.z) * z > 0 ? b : a)));
  }
  return [...out];
}

/** Radius of the footprint around the placement origin, and its top. */
export function extent(p: Placement): { radius: number; top: number } {
  const pts = corners(p);
  return {
    radius: Math.max(...pts.map((q) => Math.hypot(q.x - p.x, q.z - p.z))), top: Math.max(...pts.map((q) => q.y)),
  };
}

type Pt = { x: number; y: number };
export function convex(pts: Pt[]): Pt[] {
  const s = [...pts].sort((a, b) => a.x - b.x || a.y - b.y);
  const half = (list: Pt[]) => {
    const out: Pt[] = [];
    for (const p of list) {
      while (out.length > 1) {
        const [a, b] = [out[out.length - 2]!, out[out.length - 1]!];
        if ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) > 0) break;
        out.pop();
      }
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...half(s), ...half(s.reverse())];
}

const inside = (hull: Pt[], x: number, y: number, slack: number): boolean => distance(hull, x, y) <= slack;

/** How far a point is from an outline; 0 inside. */
export function distance(hull: Pt[], x: number, y: number): number {
  let hit = true;
  let dist = Infinity;
  hull.forEach((a, i) => {
    const b = hull[(i + 1) % hull.length]!;
    const [ex, ey, px, py] = [b.x - a.x, b.y - a.y, x - a.x, y - a.y];
    if (ex * py - ey * px < 0) hit = false;
    const t = Math.min(1, Math.max(0, (px * ex + py * ey) / (ex * ex + ey * ey || 1)));
    dist = Math.min(dist, Math.hypot(px - t * ex, py - t * ey));
  });
  return hit ? 0 : dist;
}

/** Area and longest extent of an outline. */
function size(hull: Pt[]): { area: number; length: number } {
  let [area, length] = [0, 0];
  hull.forEach((a, i) => {
    const b = hull[(i + 1) % hull.length]!;
    area += (a.x * b.y - b.x * a.y) / 2;
    for (const c of hull) length = Math.max(length, Math.hypot(c.x - a.x, c.y - a.y));
  });
  return { area: Math.abs(area), length };
}
/** Mean width in pixels up to which a part counts as hard to hit. */
const THIN = 15;
