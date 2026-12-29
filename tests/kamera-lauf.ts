import { readFileSync } from 'node:fs';
import * as THREE from 'three/webgpu';
import { Forecast } from '../src/game/forecast.ts';
import type { Moment } from '../src/game/forecast.ts';
import { Session } from '../src/game/session.ts';
import { LEVELS } from '../src/levels/index.ts';
import { CameraRig } from '../src/render/camera.ts';
import type { CameraPose } from '../src/render/camera.ts';
import { COUNTDOWN } from '../src/sim/parts/rakete.ts';
import type { LevelDef, Placement, SimEvent } from '../src/sim/index.ts';
import { homePose } from '../src/ui/stage.ts';
import type { Cover } from '../src/ui/stage.ts';

/** Plays runs with the real camera and without any graphics, and measures how calm the camera is and what it shows. */

type Spot = Omit<Placement, 'id'>;
export interface Lauf { name: string; level: LevelDef; placed: Spot[] }

const level = (n: number): LevelDef => LEVELS[n - 1]!;
/** The reference solution without some of its parts, or with some of them turned or moved. */
const attempt = (n: number, name: string, change: (s: Spot[]) => Spot[]): Lauf => ({ name: `${n} ${name}`, level: level(n), placed: change(structuredClone(level(n).solution)) });

export const SOLUTIONS: Lauf[] = LEVELS.map((l) => ({ name: `${l.n}`, level: l, placed: l.solution }));
/** What players do: a row is missing, a curve points the wrong way, something stands beside its place, half of it is not there yet. */
export const ATTEMPTS: Lauf[] = [
  attempt(1, 'eine Reihe fehlt', (s) => s.slice(0, 1)),
  attempt(2, 'Kurve falsch herum', (s) => s.map((p, i) => (i === 1 ? { ...p, yaw: 90, params: { richtung: 'rechts' } } : p))),
  attempt(5, 'Bowlingkugel fehlt', (s) => s.slice(0, 2)),
  attempt(14, 'Bande verdreht', (s) => s.map((p) => (p.part === 'bande' ? { ...p, yaw: 45 } : p))),
  attempt(17, 'halb gebaut', (s) => s.slice(0, 3)),
];

/** `cameraBounds` of a room: beyond them the walls push the camera in. */
export const boundsOf = (world: string) => (JSON.parse(readFileSync(`public/envs/${world}/env.json`, 'utf8')) as { cameraBounds: { min: [number, number, number]; max: [number, number, number] } }).cameraBounds;
/** The real camera in a real room, without any graphics. */
export function cameraIn(world: string, width: number, height: number, Rig = CameraRig): { camera: THREE.PerspectiveCamera; rig: CameraRig } {
  const camera = new THREE.PerspectiveCamera(40, width / height, 0.02, 50);
  const rig = new Rig(camera, { style: {}, addEventListener: () => {}, clientHeight: height } as unknown as HTMLElement);
  const { min, max } = boundsOf(world);
  rig.setBounds(min, max);
  return { camera, rig };
}

export interface Window { name: string; width: number; height: number }
export const WINDOWS: Window[] = [
  { name: '4:3 quer', width: 1366, height: 1024 }, { name: '3:4 hoch', width: 1024, height: 1366 }, { name: '16:10', width: 1440, height: 900 },
];

/** As INTEREST in src/render/engine.ts. */
export const INTEREST: Partial<Record<SimEvent['type'], number>> = {
  trigger: 1.2, ignite: 1.1, explode: 2.2, launch: 1.6, pop: 1.3, cut: 1, melt: 0.7, ring: 1.3, click: 0.8, signal: 0.5, done: 1.4, bounce: 0.3,
};

/** Where the interface lies when a level opens, as measured with tools/spielblick.ts. The player's view keeps clear of it. */
export function covers(l: LevelDef, { width: w, height: h }: Window): Cover[] {
  const box = (left: number, top: number, right: number, bottom: number): Cover => ({ left, top, right, bottom });
  const kinds = Math.min(6, new Set(l.inventory.map((i) => i.part + JSON.stringify(i.params ?? {}))).size);
  if (w / h >= 1.5) { // with a mouse: a little smaller, and no arrows beside the magnifiers
    const tray = 36 + kinds * 101;
    return [
      box(11, 11, 75, 75), box(73, 11, 563, 88), box(w - 273, 11, w - 11, 77), box(w - 116, h - 248, w - 58, h - 146),
      box(w - 153, h - 146, w - 20, h - 13), box((w - tray) / 2, h - 135, (w + tray) / 2, h - 11), { ...box(11, 90, 681, 283), passing: true },
    ];
  }
  const tray = 37 + kinds * 109;
  const left = w > h ? (w - tray) / 2 : 12;
  return [
    box(12, 12, 84, 84), box(83, 12, w > h ? 613 : 714, 94), box(w - 311, 12, w - 12, 86), box(w - 126, h - 374, w - 61, h - 157),
    box(w - 164, h - 157, w - 21, h - 14), box(left, h - 145, left + tray, h - 12), { ...box(12, 101, 732, 307), passing: true },
  ];
}
/** The same during a run, on a touch screen: the signs of several goals, the magnifiers, the speeds and the knob. */
export const overRun = ({ goal }: LevelDef, { width: w, height: h }: Window): Cover[] => {
  const box = (left: number, top: number, right: number, bottom: number): Cover => ({ left, top, right, bottom });
  return [...(goal.length > 1 ? [box(12, 12, 161, 91)] : []), box(w - 125, h - 373, w - 62, h - 158), box(w - 437, h - 115, w - 165, h - 48), box(w - 164, h - 157, w - 21, h - 14)];
};
export const seat = (l: LevelDef, w: Window): CameraPose => {
  Object.assign(globalThis, { innerWidth: w.width, innerHeight: w.height });
  return homePose(l, covers(l, w));
};

export interface Frame {
  t: number;
  eye: THREE.Vector3; dir: THREE.Vector3; target: THREE.Vector3;
  /** Metres to the middle of the machine along the line of sight, and degrees of the lens from top to bottom. */
  reach: number; fov: number;
  /**
   * What moves on the table and has not left the chain, the fastest first: is it safe from the edges, and how many points
   * wide is a marble there?
   */
  active: { id: string; safe: boolean; marble: number }[];
  /** The camera is with the rocket. */
  ride: boolean;
  phase: string;
}
export interface Film { lauf: Lauf; window: Window; frames: Frame[]; moments: Moment[]; rig: CameraRig; camera: THREE.PerspectiveCamera }

const FPS = 60;
const MARBLE = 0.06;
/** Metres per second from which something counts as moving. */
const MOVING = 0.12;
/**
 * The part of the picture where something can be seen well: not at the edge, not under the buttons of a run. Goals come
 * first: where a wall leaves too little room for everything, a ball may come this close to the edge (level 39).
 */
export const safe = (v: THREE.Vector3): boolean => v.z < 1 && Math.abs(v.x) < 0.92 && v.y > -0.8 && v.y < 0.85;

export interface Options {
  /** How much faster than the run the forecast is computed when it only starts with it; Infinity: it is ready. */
  pace?: number;
  /** Seconds the film goes on after the win; the card appears after 2.6. */
  after?: number;
  windows?: Window[];
  speed?: number;
  /** Where the player looks from when pressing the knob; the seat of the level by default. */
  from?: (l: LevelDef, w: Window) => CameraPose;
  /** Called before every frame of the camera. */
  each?: (rig: CameraRig, t: number, w: Window) => void;
  /** Stand-ins, for comparison with an older camera. */
  parts?: { CameraRig: typeof CameraRig; Forecast: typeof Forecast };
}

export function film(lauf: Lauf, o: Options = {}): Film[] {
  const { pace = Infinity, after = 2.6, windows = WINDOWS, speed = 1, from = seat, each, parts = { CameraRig, Forecast } } = o;
  const l = lauf.level;
  const s = new Session();
  s.load(l, lauf.placed);
  if (s.placements.length !== lauf.placed.length) throw new Error(`${lauf.name}: ein Teil darf dort nicht stehen`);
  s.speed = speed;
  const forecast = new parts.Forecast(l, s.placements);
  forecast.advance();
  const films = windows.map((window): Film => {
    const pose = from(l, window);
    const { camera, rig } = cameraIn(l.world, window.width, window.height, parts.CameraRig);
    rig.panels = overRun(l, window).map((c) => ({ x0: (2 * c.left) / window.width - 1, x1: (2 * c.right) / window.width - 1, y0: 1 - (2 * c.bottom) / window.height, y1: 1 - (2 * c.top) / window.height }));
    rig.overview = seat(l, window);
    rig.set(pose);
    rig.update(0);
    return { lauf, window, frames: [], moments: forecast.moments, rig, camera };
  });
  s.on('sim', (e) => {
    const w = e.type === 'impact' ? Math.min(0.5, e.strength * 0.12) : (INTEREST[e.type] ?? 0);
    for (const { rig } of films) {
      if (w) rig.notice(e.part, w);
      const part = s.world.parts.get(e.part);
      if (e.type === 'ignite' && part?.def.id === 'rakete' && l.world === 'sternwarte') rig.launch(s.world, part, s.world.time + COUNTDOWN);
    }
  });
  const machine = new THREE.Vector3();
  const all = [...l.fixed, ...s.placements];
  for (const p of all) machine.add(new THREE.Vector3(p.x, p.y, p.z).divideScalar(all.length));
  s.start();
  for (const { rig } of films) rig.setFollow(true);
  const v = new THREE.Vector3();
  let end = Infinity;
  while (s.phase !== 'failed' && s.world.time < end) {
    s.update(1 / FPS);
    const t = s.world.time;
    if (s.phase === 'won') end = Math.min(end, t + after * speed);
    if (s.quietFor > 1.8) end = Math.min(end, t); // the interface takes over
    const cues = forecast.at(t).filter((m) => m.t < t * pace);
    const ways = forecast.ways.filter((m) => m.t <= t + 0.1 && m.until >= t - 0.1);
    const moving = [...s.world.parts.values()].flatMap((p) => [...p.bodies.values()].flatMap((b) => {
      if (!b.alive || !b.rb.isDynamic() || b.rb.isSleeping()) return [];
      const [at, vel] = [b.rb.translation(), b.rb.linvel()];
      const pace = Math.hypot(vel.x, vel.y, vel.z);
      if (pace < MOVING || at.y < -0.05 || Math.abs(at.x) > 1.32 || Math.abs(at.z) > 0.72 || p.def.id === 'rakete') return [];
      if (!ways.some((m) => Math.max(Math.abs(at.x - m.x), Math.abs(at.y - m.y), Math.abs(at.z - m.z)) < 0.1)) return [];
      return [{ id: p.id, at, pace }];
    })).sort((a, b) => b.pace - a.pace);
    for (const f of films) {
      f.rig.cues = cues;
      each?.(f.rig, t, f.window);
      f.rig.update(1 / FPS, s.world, true, s.alpha);
      const { camera, rig } = f;
      const tall = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 2;
      const dir = camera.getWorldDirection(new THREE.Vector3());
      f.frames.push({
        t, eye: camera.position.clone(), dir, target: rig.target.clone(), reach: v.copy(machine).sub(camera.position).dot(dir), fov: camera.fov,
        active: moving.map((m) => {
          v.set(m.at.x, m.at.y, m.at.z).applyMatrix4(camera.matrixWorldInverse);
          const marble = (MARBLE / (-v.z * tall)) * f.window.height;
          return { id: m.id, safe: safe(v.applyMatrix4(camera.projectionMatrix)), marble };
        }),
        ride: rig.ride !== null, phase: s.phase,
      });
    }
  }
  forecast.dispose();
  return films;
}

export interface Measure {
  /** How often the picture changes between getting closer and getting wider (moves of less than 4 % do not count). */
  turns: number;
  /** Widest and narrowest picture compared with the first one. */
  zoom: [number, number];
  /**
   * Metres per second of the target across the picture (along the line of sight it changes nothing), degrees per second of
   * the view, and metres per second towards the machine or away from it; at most and on average.
   */
  target: [number, number]; turn: [number, number]; reach: [number, number];
  /** Degrees between the longest and the shortest lens. */
  lens: number;
  /** Until the win: part of the time in which the fastest thing is well in the picture, and the same for everything that moves. */
  seen: number; all: number;
  /** Points a marble is wide where the action is: the smallest value. */
  marble: number;
}

/** Everything but the ride with the rocket, which is a scene of its own. */
export function measure(f: Film): Measure {
  const frames = f.frames.filter((x) => !x.ride);
  const speed = (d: (a: Frame, b: Frame) => number): [number, number] => {
    const all = frames.slice(1).flatMap((b, i) => (b.t - frames[i]!.t < 0.1 ? [d(frames[i]!, b) * FPS] : []));
    return [Math.max(0, ...all), all.reduce((x, y) => x + y, 0) / Math.max(1, all.length)];
  };
  const size = frames.map((x) => x.reach * Math.tan(THREE.MathUtils.degToRad(x.fov / 2)));
  let [low, high, way, turns] = [size[0]!, size[0]!, 0, 0];
  for (const s of size) {
    if (way >= 0 && s < high / 1.04) { if (way > 0) turns++; way = -1; low = s; }
    else if (way <= 0 && s > low * 1.04) { if (way < 0) turns++; way = 1; high = s; }
    low = Math.min(low, s);
    high = Math.max(high, s);
    if (way > 0) low = high; // the next turn counts from here
    if (way < 0) high = low;
  }
  const across = new THREE.Vector3();
  const played = frames.filter((x) => x.phase === 'run'); // what still rolls after the win means nothing
  const lead = played.flatMap((x) => (x.active[0] ? [x.active[0]] : []));
  const every = played.flatMap((x) => x.active);
  const share = (l: { safe: boolean }[]): number => (l.length ? l.filter((x) => x.safe).length / l.length : 1);
  return {
    turns, zoom: [Math.max(...size) / size[0]!, Math.min(...size) / size[0]!],
    target: speed((a, b) => across.subVectors(b.target, a.target).projectOnPlane(b.dir).length()), turn: speed((a, b) => THREE.MathUtils.radToDeg(a.dir.angleTo(b.dir))), reach: speed((a, b) => Math.abs(a.reach - b.reach)),
    lens: Math.max(...frames.map((x) => x.fov)) - Math.min(...frames.map((x) => x.fov)),
    seen: share(lead), all: share(every), marble: Math.min(Infinity, ...lead.map((x) => x.marble)),
  };
}

