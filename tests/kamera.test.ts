import * as THREE from 'three/webgpu';
import { beforeAll, describe, expect, it } from 'vitest';
import { Forecast } from '../src/game/forecast.ts';
import type { Moment } from '../src/game/forecast.ts';
import { LEVELS } from '../src/levels/index.ts';
import { CameraRig } from '../src/render/camera.ts';
import type { CameraPose } from '../src/render/camera.ts';
import { initPhysics } from '../src/sim/index.ts';
import type { LevelDef } from '../src/sim/index.ts';
import { beside, blocked, corners, homePose, ROOMS, samples, shiftWith, showPose } from '../src/ui/stage.ts';
import { ATTEMPTS, boundsOf, cameraIn, film, measure, overRun, safe, seat, SOLUTIONS, WINDOWS } from './kamera-lauf.ts';
import type { Film, Lauf } from './kamera-lauf.ts';

/**
 * Plays the reference solutions and typical failed attempts with the real camera and without any graphics, and checks
 * that the camera stays calm and that whatever matters is in the picture. tools/ui-test.ts (`gang`) does the same with
 * the real game.
 */

beforeAll(() => initPhysics());

it.each(Object.entries(ROOMS))('kennt die Wände von %s', (world, { x0, x1, y, z0, z1 }) => {
  const { min, max } = boundsOf(world);
  expect([x0, x1, y, z0, z1]).toEqual([min[0], max[0], max[1], min[2], max[2]]);
});

it('nimmt im Hochformat die Richtung, die ein Level dafür vorgibt', () => {
  const l = LEVELS[0]!;
  const old = { innerWidth: globalThis.innerWidth, innerHeight: globalThis.innerHeight };
  const upright = { azimuth: 15, polar: 50 };
  const pose = (own: boolean, w: number, hgt: number) => {
    Object.assign(globalThis, { innerWidth: w, innerHeight: hgt });
    return homePose(own ? { ...l, camera: { ...l.camera!, upright } } : l, []);
  };
  try {
    expect(pose(true, 1024, 1366).azimuth).toBe(15);
    expect(pose(true, 1366, 1024)).toEqual(pose(false, 1366, 1024));
    expect(pose(true, 1512, 860)).toEqual(pose(false, 1512, 860));
  } finally {
    Object.assign(globalThis, old);
  }
});

it('zeigt hochkant auch von vorn die ganze Maschine: so dreht sich der Tisch zu den Tipps', () => {
  const old = { innerWidth: globalThis.innerWidth, innerHeight: globalThis.innerHeight };
  const [w, hgt] = [1024, 1366];
  Object.assign(globalThis, { innerWidth: w, innerHeight: hgt });
  const covers = [[0, 0, w, 90], [565, 90, 1010, 370], [900, 990, 960, 1210], [0, 1220, 500, hgt], [860, 1210, 1000, 1350]]
    .map(([left, top, right, bottom]) => ({ left: left!, top: top!, right: right!, bottom: bottom! }));
  try {
    for (const l of LEVELS) {
      const { azimuth, polar } = l.camera!;
      const pose = homePose({ ...l, camera: { ...l.camera!, upright: { azimuth, polar } } }, covers);
      expect(Math.abs(pose.azimuth - azimuth), `Level ${l.n}`).toBeLessThan(40);
      const { camera: lens, rig } = cameraIn(l.world, w, hgt);
      rig.set(pose);
      rig.update(0.001);
      const out = [...l.fixed, ...l.solution.map((p) => ({ ...p, id: '' }))].flatMap(samples)
        .map((q) => new THREE.Vector3(q.x, q.y, q.z).project(lens)).reduce((m, v) => Math.max(m, Math.abs(v.x), Math.abs(v.y)), 0);
      expect(out, `Level ${l.n}`).toBeLessThan(1.03);
    }
  } finally {
    Object.assign(globalThis, old);
  }
});

// Shelf, knob, buttons and goal as they lie in level 110, the slip with all three hints last: how many letters go in a
// line, how high a line is, and the rest of the slip. As measured in the game.
const TIPS: [string, number, number, [number, number, number, number][], [number, number, number]][] = [
  ['quer', 1366, 1024, [[12, 12, 84, 84], [83, 12, 942, 118], [1055, 12, 1354, 86], [12, 112, 76, 176], [1241, 651, 1305, 867], [446, 879, 919, 1011], [1209, 868, 1337, 1004], [906, 88, 1354, 88]], [33, 26.5, 198]],
  ['hoch', 1024, 1366, [[12, 12, 84, 84], [83, 12, 714, 118], [714, 12, 1012, 86], [12, 112, 76, 176], [898, 992, 963, 1208], [12, 1222, 485, 1354], [860, 1210, 1002, 1350], [165, 110, 1012, 110]], [74, 26.5, 198]],
  ['Mac', 1512, 860, [[10, 10, 73, 73], [71, 10, 873, 107], [1246, 10, 1502, 75], [10, 103, 65, 158], [1400, 480, 1455, 717], [541, 729, 971, 850], [1363, 716, 1492, 848], [1095, 76, 1502, 76]], [33, 24, 180]],
];
it.each(TIPS)('rückt %s neben den Zettel mit allen drei Tipps: Ziele und leere Plätze bleiben frei', (name, w, hgt, boxes, [letters, line, rest]) => {
  const old = { innerWidth: globalThis.innerWidth, innerHeight: globalThis.innerHeight };
  Object.assign(globalThis, { innerWidth: w, innerHeight: hgt });
  const hidden = new Map<number, string>();
  const cut = new Set<number>();
  try {
    for (const l of LEVELS) {
      const slip = l.hints.reduce((sum, t) => sum + Math.ceil(t.length / letters) * line, rest);
      const covers = boxes.map(([left, top, right, bottom], i) => ({ left, top, right, bottom: i === boxes.length - 1 ? top + slip : bottom }));
      const { azimuth, polar } = l.camera!;
      const pose = homePose(name === 'hoch' ? { ...l, camera: { ...l.camera!, upright: { azimuth, polar } } } : l, covers);
      const { camera: lens, rig } = cameraIn(l.world, w, hgt);
      rig.set(pose);
      rig.update(0.001);
      const solution = l.solution.map((q) => ({ ...q, id: '' }));
      for (const q of [...l.fixed, ...solution].flatMap(samples)) {
        const v = new THREE.Vector3(q.x, q.y, q.z).project(lens);
        if (Math.max(Math.abs(v.x), Math.abs(v.y)) > 1.03) cut.add(l.n);
      }
      for (const p of [...l.fixed.filter((f) => l.goal.some((g) => g.part === f.id)), ...solution]) {
        const all = samples(p).map((q) => new THREE.Vector3(q.x, q.y, q.z).project(lens)).map((v) => [((v.x + 1) * w) / 2, ((1 - v.y) * hgt) / 2] as const);
        const lost = all.filter(([x, y]) => x < 0 || x > w || y < 0 || y > hgt || covers.some((c) => x > c.left && x < c.right && y > c.top && y < c.bottom));
        if (lost.length > all.length / 2) hidden.set(l.n, p.part);
      }
    }
  } finally {
    Object.assign(globalThis, old);
  }
  // A few machines are as large as the table. Before, it was nearly every second level.
  expect(hidden.size, JSON.stringify([...hidden])).toBeLessThan(4);
  // Upright and on the Mac the walls of the laboratory used to cut off one in ten.
  expect(cut.size, `am Rand abgeschnitten: ${[...cut]}`).toBeLessThan(4);
});

/** Part of the time around a moment (or before the goal is reached) in which its place is well in the picture. */
function shares(f: Film): { m: Moment; share: number }[] {
  const { camera, frames, moments } = f;
  const eye = camera.clone();
  const at = new THREE.Vector3();
  return moments.filter((m) => m.rank >= 2).map((m) => {
    const near = frames.filter((x) => !x.ride && (m.type === 'ziel' ? x.t > m.t - 1.5 && x.t <= m.t : Math.abs(x.t - m.t) < 0.25));
    const inside = near.filter((x) => {
      eye.position.copy(x.eye);
      eye.lookAt(at.copy(x.eye).add(x.dir));
      eye.fov = x.fov;
      eye.updateProjectionMatrix();
      eye.updateMatrixWorld(true);
      return safe(at.set(m.x, m.y, m.z).project(eye));
    });
    return { m, share: near.length ? inside.length / near.length : 1 }; // none: the camera is with the rocket
  });
}

/** Seconds the camera has to get from the view while building to that of the run. */
const GLIDE = 2.5;
/** The goals that are cut off by the edge or lie under the buttons after that, and for how much of the time. */
function hidden(f: Film): string[] {
  const { level } = f.lauf, { width: w, height: h } = f.window;
  const eye = f.camera.clone(), at = new THREE.Vector3(), over = overRun(level, f.window);
  const frames = f.frames.filter((x) => !x.ride && x.t > GLIDE);
  return level.goal.flatMap(({ part }) => {
    const goal = level.fixed.find((p) => p.id === part)!;
    if (goal.part === 'rakete') return [];
    const bad = frames.filter((x) => {
      eye.position.copy(x.eye);
      eye.lookAt(at.copy(x.eye).add(x.dir));
      eye.fov = x.fov;
      eye.updateProjectionMatrix();
      eye.updateMatrixWorld(true);
      const q = corners(goal).map((c) => at.set(c.x, c.y, c.z).project(eye).clone());
      const [xs, ys] = [q.map((c) => ((c.x + 1) / 2) * w), q.map((c) => ((1 - c.y) / 2) * h)];
      const b = { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
      return b.left < 0 || b.top < 0 || b.right > w || b.bottom > h || over.some((c) => b.right > c.left && b.left < c.right && b.bottom > c.top && b.top < c.bottom);
    });
    return bad.length ? [`${f.window.name}: ${part} ${Math.round((100 * bad.length) / frames.length)} %`] : [];
  });
}

/** How calm it has to be. */
function calm(f: Film): void {
  const m = measure(f);
  const where = `${f.lauf.name}, ${f.window.name}`;
  expect(m.turns, `${where}: Wechsel zwischen Heran und Zurück`).toBeLessThanOrEqual(1);
  expect(m.lens, `${where}: Änderung der Brennweite in Grad`).toBeLessThan(0.01);
  expect(m.turn[0], `${where}: Drehung in Grad/s`).toBeLessThan(0.01);
  expect(m.target[0], `${where}: Ziel in m/s, höchstens`).toBeLessThan(0.35);
  expect(m.target[1], `${where}: Ziel in m/s, im Mittel`).toBeLessThan(0.08);
  expect(m.reach[0], `${where}: Abstand in m/s, höchstens`).toBeLessThan(0.45);
  expect(m.reach[1], `${where}: Abstand in m/s, im Mittel`).toBeLessThan(0.11);
  expect(m.zoom[1], `${where}: nie deutlich näher als am Anfang`).toBeGreaterThan(0.9);
  expect(m.zoom[0], `${where}: nicht viel weiter weg als am Anfang`).toBeLessThan(1.5);
  expect(m.marble, `${where}: Murmel in Punkten, wo etwas geschieht`).toBeGreaterThan(19);
}

describe('Kamera im Lauf', () => {
  // Mostly the forecast is ready when the player presses the knob: it is computed in the pauses while building.
  for (const l of SOLUTIONS) it(`Level ${l.name}: ruhig, und alles Wichtige ist im Bild`, () => {
    for (const f of film(l)) {
      calm(f);
      expect(measure(f).seen, `${f.window.name}: Anteil der Zeit, in der das aktive Teil gut im Bild ist`).toBeGreaterThan(0.93);
      expect(hidden(f), 'Ziele am Rand oder unter den Knöpfen').toEqual([]);
      for (const { m, share } of shares(f)) if (m.type === 'ziel' || m.rank >= 3) expect(share, `${f.window.name}: ${m.type} ${m.id} bei ${m.t.toFixed(1)} s`).toBeGreaterThan(0.9);
    }
  });
  for (const l of ATTEMPTS) it(`Fehlversuch ${l.name}: ebenso ruhig`, () => {
    for (const f of film(l)) {
      calm(f);
      expect(measure(f).seen, f.window.name).toBeGreaterThan(0.85);
      expect(hidden(f), 'Ziele am Rand oder unter den Knöpfen').toEqual([]);
    }
  });
  // Otherwise the forecast starts with the run and is about twice as fast.
  for (const n of [2, 9, 19]) it(`Level ${n}: auch wenn der Vorauslauf erst mit dem Start beginnt`, () => {
    for (const f of film(SOLUTIONS[n - 1]!, { pace: 2.5 })) {
      calm(f);
      expect(measure(f).seen, f.window.name).toBeGreaterThan(0.85);
    }
  });
});

describe('Was aus der Kette ausgeschieden ist', () => {
  /** A ball comes down a ramp and rolls across the empty table; the bell stands somewhere else. */
  const level = (x: number, z: number): LevelDef => ({
    ...LEVELS[0]!, goal: [{ part: 'ziel', state: 'done' }], inventory: [], solution: [],
    fixed: [{ id: 'ziel', part: 'glocke', x, y: 0, z, yaw: 0 }, { id: 'rampe', part: 'rampe', x: -0.7, y: 0, z: 0, yaw: 0 }, { id: 'kugel', part: 'stahlkugel', x: -0.85, y: 0.25, z: 0, yaw: 0 }],
  });
  /** How far across the table the way of the ball counts, metres. */
  const ways = (l: LevelDef): number => {
    const forecast = new Forecast(l, []);
    forecast.advance();
    return Math.max(...forecast.ways.filter((m) => m.id === 'kugel').map((m) => m.x));
  };
  it('zählt nach ein paar Zentimetern nicht mehr', () => {
    expect(ways(level(-1, 0.5))).toBeLessThan(-0.2);
  });
  it('zählt weiter, solange es auf ein offenes Ziel zurollt', () => {
    expect(ways(level(0.8, 0.15))).toBeGreaterThan(0.7);
  });
  it('zieht die Kamera nicht mit', () => {
    for (const f of film({ name: 'Rampe', level: level(-1, 0.5), placed: [] })) {
      calm(f);
      expect(hidden(f)).toEqual([]);
      expect(f.frames.at(-1)!.target.distanceTo(f.frames[0]!.target), f.window.name).toBeLessThan(0.1);
    }
  });
});

describe('Nach dem Lauf', () => {
  it('kommt die Stelle, an der es endete, ins Bild, ohne ein offenes Ziel hinauszuschieben', () => {
    const level = LEVELS[0]!, goal = corners(level.fixed.find((p) => p.id === 'glocke')!);
    for (const w of WINDOWS) {
      const from = seat(level, w), end = { x: -1.05, y: 0, z: 0.45 };
      const area = (m: number) => ({ left: w.width * m, top: w.height * m, right: w.width * (1 - m), bottom: w.height * (1 - m) });
      const to = shiftWith([end], goal, from, area(0.1), area(0.04), level.fixed);
      expect([to.azimuth, to.polar, to.distance], w.name).toEqual([from.azimuth, from.polar, from.distance]);
      const { camera, rig } = cameraIn(level.world, w.width, w.height);
      rig.set(to);
      rig.update(0);
      camera.updateMatrixWorld();
      for (const q of [end, ...goal]) {
        const p = new THREE.Vector3(q.x, q.y, q.z).project(camera);
        expect(Math.max(Math.abs(p.x), Math.abs(p.y)), w.name).toBeLessThan(0.96);
      }
    }
  });
});

describe('Blick beim Öffnen', () => {
  /** From where the camera really stands: the parts of which more than `most` is hidden behind a fixed part. */
  const hiding = (l: LevelDef, w: (typeof WINDOWS)[number], most: number): string[] => {
    const { camera, rig } = cameraIn(l.world, w.width, w.height);
    rig.set(seat(l, w));
    rig.update(0);
    return l.fixed.filter((p) => l.goal.some((g) => g.part === p.id)).filter((p) => {
      const points = samples(p), others = l.fixed.filter((q) => q !== p);
      return points.filter((q) => blocked(camera.position, q, others)).length / points.length > most;
    }).map((p) => p.id);
  };
  for (const l of LEVELS) it(`Level ${l.n}: kein Teil verdeckt das Ziel`, () => {
    for (const w of WINDOWS) expect(hiding(l, w, 0.65), w.name).toEqual([]);
  });
  it('quer bleibt der gestaltete Blick, solange nichts verdeckt ist', () => {
    const l = LEVELS[1]!, [w] = WINDOWS;
    const plain = { ...l, goal: [] };
    expect(seat(l, w!)).toEqual(seat(plain, w!));
  });
});

describe('Blick beim Start', () => {
  const level = SOLUTIONS[8]!;
  const start = (l: Lauf, from: (home: CameraPose) => CameraPose): Film[] => film(l, { from: (x, w) => from(seat(x, w)) });

  it('wer nah an einem Teil sitzt, sieht trotzdem den Lauf', () => {
    const first = level.level.fixed[0]!;
    for (const f of start(level, (p) => ({ ...p, target: [first.x, first.y + 0.05, first.z], distance: 0.7 }))) {
      expect(measure(f).turns, f.window.name).toBeLessThanOrEqual(1);
      expect(measure(f).seen, f.window.name).toBeGreaterThan(0.8);
    }
  });
  it('ein Blick, der die Maschine zeigt, bleibt', () => {
    for (const f of start(level, (p) => ({ ...p, azimuth: p.azimuth + 25, distance: p.distance * 1.15 }))) {
      expect(measure(f).turn[0], f.window.name).toBeLessThan(0.01);
      expect(measure(f).turns, f.window.name).toBe(0);
    }
  });
  it('wer mitten im Anflug startet, behält dessen Ziel', () => {
    for (const w of WINDOWS) {
      const { camera, rig } = film(level, { windows: [w], from: (l, x) => ({ ...seat(l, x), distance: 3.4 }), after: 0 })[0]!;
      const to = { ...seat(level.level, w), azimuth: 12 };
      rig.setFollow(false);
      void rig.flyTo(to, 1);
      for (let i = 0; i < 20; i++) rig.update(1 / 60);
      rig.setFollow(true);
      for (let i = 0; i < 240; i++) rig.update(1 / 60, null, true);
      expect(rig.pose().distance, w.name).toBeCloseTo(to.distance, 2);
      expect(rig.pose().azimuth, w.name).toBeCloseTo(12, 1);
      expect(camera.fov).toBeGreaterThan(20);
    }
  });
});

describe('Der Spieler greift ein', () => {
  const lauf = SOLUTIONS[6]!;
  type Hand = Record<'onDown' | 'onMove' | 'onUp' | 'onWheel', (e: unknown) => void>;
  const touch = (x: number, y: number) => ({ pointerId: 1, clientX: x, clientY: y, button: 0, timeStamp: x * 10, preventDefault: () => {} });
  /** Plays a run in which something happens after one second, and returns the poses from then on. */
  const run = (act: (rig: CameraRig, hand: Hand) => void): { poses: CameraPose[]; following: boolean } => {
    const poses: CameraPose[] = [];
    let [done, following] = [false, true];
    film(lauf, { windows: [WINDOWS[0]!], after: 0, each: (rig, t) => {
      if (t > 1 && !done) {
        done = true;
        act(rig, rig as unknown as Hand);
      }
      if (t > 1.5) poses.push(rig.pose());
      following = rig.following;
    } });
    return { poses, following };
  };
  const drag = (hand: Hand, far: number): void => {
    hand.onDown(touch(500, 500));
    for (let i = 1; i <= 8; i++) hand.onMove(touch(500 + (far * i) / 8, 500));
    hand.onUp({ ...touch(500 + far, 500), timeStamp: 1e6 });
  };

  it('wer dreht, behält die Kamera bis zum Ende des Laufs', () => {
    const { poses, following } = run((_, hand) => drag(hand, 200));
    expect(following).toBe(false);
    expect(poses.length).toBeGreaterThan(100);
    const [a, b] = [poses[30]!, poses.at(-1)!];
    expect(Math.abs(a.azimuth - run(() => {}).poses[30]!.azimuth)).toBeGreaterThan(10);
    expect(b.azimuth).toBeCloseTo(a.azimuth, 1);
    expect(b.distance).toBeCloseTo(a.distance, 2);
  });
  it('ein Tippen auf den Tisch ändert nichts', () => {
    expect(run((_, hand) => drag(hand, 6)).following).toBe(true);
  });
  it('Mausrad und Knöpfe zählen auch', () => {
    expect(run((_, hand) => hand.onWheel({ ...touch(500, 500), deltaMode: 0, deltaX: 0, deltaY: 100, ctrlKey: false })).following).toBe(false);
    expect(run((rig) => void rig.flyTo({ ...rig.pose(), distance: 2 }, 0.3)).following).toBe(false);
  });
  it('der nächste Lauf gehört wieder der Regie', () => {
    const { rig } = film(lauf, { windows: [WINDOWS[0]!], after: 0 })[0]!;
    void rig.flyTo(rig.pose(), 0.2);
    expect(rig.following).toBe(false);
    rig.setFollow(false);
    rig.setFollow(true);
    expect(rig.following).toBe(true);
  });
});

describe('Erschütterung und Raketenflug', () => {
  const rigAt = (): { rig: CameraRig; camera: THREE.PerspectiveCamera } => {
    const camera = new THREE.PerspectiveCamera(40, 4 / 3, 0.02, 50);
    const rig = new CameraRig(camera, { style: {}, addEventListener: () => {} } as unknown as HTMLElement);
    rig.set({ target: [0, 0.1, 0], azimuth: 0, polar: 60, distance: 2.2 });
    rig.update(0);
    return { rig, camera };
  };
  /** Largest way from the resting place, metres. */
  const swing = (strength: number): number => {
    const { rig, camera } = rigAt();
    const rest = camera.position.clone();
    rig.shake({ x: 0, y: 0.1, z: 0 }, strength);
    let most = 0;
    for (let i = 0; i < 60; i++) {
      rig.update(1 / 60);
      most = Math.max(most, camera.position.distanceTo(rest));
    }
    return most;
  };
  it('nur Explosionen erschüttern das Bild, und nur wenig', () => {
    expect(swing(0.35)).toBe(0); // a cannon, a landing weight
    expect(swing(1)).toBeGreaterThan(0);
    expect(swing(3)).toBeLessThan(0.006);
  });
  it('hin zur Rampe, hinauf und zurück ohne Hast', () => {
    for (const f of film(SOLUTIONS[19]!, { after: 12 })) {
      const ride = f.frames.filter((x) => x.ride);
      expect(ride.length, f.window.name).toBeGreaterThan(500);
      const pairs = ride.slice(1).map((b, i) => [ride[i]!, b] as const);
      expect(Math.max(...pairs.map(([a, b]) => a.eye.distanceTo(b.eye) * 60)), `${f.window.name}: m/s`).toBeLessThan(1.6);
      expect(Math.max(...pairs.map(([a, b]) => THREE.MathUtils.radToDeg(a.dir.angleTo(b.dir)) * 60)), `${f.window.name}: Grad/s`).toBeLessThan(50);
    }
  });
});

describe('Karte „Geschafft“', () => {
  // Where src/ui/ui.css puts the card: on the right, in upright windows at the bottom.
  const card = (w: number, h: number) => {
    const high = 540;
    if (w > h) return { left: w - 474, right: w - 34, top: (h - high) / 2 - 10, bottom: (h + high) / 2 + 10 };
    const wide = Math.min(544, w - 32);
    return { left: (w - wide) / 2, right: (w + wide) / 2, top: h - 40 - high, bottom: h - 40 };
  };
  for (const l of LEVELS) it(`Level ${l.n}: das Ziel liegt neben der Karte`, () => {
    const parts = [...l.fixed, ...l.solution.map((p, i) => ({ ...p, id: `teil${i}` }))];
    for (const { name, width: w, height: h } of WINDOWS) for (const g of l.goal) {
      const goal = l.fixed.find((f) => f.id === g.part);
      if (!goal || goal.part === 'rakete') continue; // the rocket is gone by then
      Object.assign(globalThis, { innerWidth: w, innerHeight: h });
      const { camera, rig } = cameraIn(l.world, w, h);
      const free = beside(card(w, h));
      const from = homePose(l, []);
      const to = showPose(goal, from, free, parts);
      expect(to.distance, `${name}, ${goal.id}: fährt nicht heran`).toBeCloseTo(from.distance, 5);
      expect(Math.abs(to.azimuth - from.azimuth), `${name}, ${goal.id}: dreht sich kaum`).toBeLessThan(40);
      rig.set(to);
      rig.update(0);
      camera.updateMatrixWorld();
      const at = corners(goal).map((q) => {
        const v = new THREE.Vector3(q.x, q.y, q.z).project(camera);
        return { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h };
      });
      const where = `${name}, ${goal.id}`;
      expect(Math.min(...at.map((q) => q.x)), `${where}: links`).toBeGreaterThan(free.left);
      expect(Math.max(...at.map((q) => q.x)), `${where}: rechts`).toBeLessThan(free.right);
      expect(Math.min(...at.map((q) => q.y)), `${where}: oben`).toBeGreaterThan(free.top);
      expect(Math.max(...at.map((q) => q.y)), `${where}: unten`).toBeLessThan(free.bottom);
      const ys = corners(goal).map((q) => q.y);
      expect(blocked(camera.position, { x: goal.x, y: (Math.min(...ys) + Math.max(...ys)) / 2, z: goal.z }, parts), `${where}: verdeckt`).toBeFalsy();
    }
  });
});
