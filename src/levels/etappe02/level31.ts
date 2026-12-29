import type { LevelDef, Placement } from '../../sim/types.ts';

/** The wall: two pillars of blocks standing on their corners leave a slit of 6 cm, a hair too narrow for any ball. */
const wall: Placement[] = [
  ...[0, 0.1].flatMap((y, i) => [-0.05, -0.25].map((z, j): Placement => (
    { id: `pfeiler${2 * i + j + 1}`, part: 'klotz', x: 0.1, y, z, yaw: 45 }))),
  ...[-0.5, 0.2].map((z, i): Placement => (
    { id: `mauer${i + 1}`, part: 'podest', x: 0.1, y: 0, z, yaw: 90, params: { hoehe: 0.2 } })),
];

/**
 * Idea: wind gets where no ball fits through. The steel ball rolls over the bellows, and the gust goes through the slit.
 * Trap: without the bellows the ball gets stuck in the slit. Without the rail the bellows stand too far away.
 */
export const level31: LevelDef = {
  n: 31, world: 'dachboden', title: 'Durch die Ritze',
  goalText: 'Läute die Glocke am Zaun.',
  story: 'In meinem Zimmer zieht es. Ich habe die Ritze gesucht und nicht gefunden. Der Wind findet sie jede Nacht.',
  goal: [{ part: 'glocke', state: 'done' }],
  fixed: [
    { id: 'kugel', part: 'stahlkugel', x: 0.5, y: 0.5, z: -0.45, yaw: 0 },
    { id: 'bahn1', part: 'schiene', x: 0.45, y: 0.45, z: -0.45, yaw: 180 },
    { id: 'bahn2', part: 'schiene', x: 0.15, y: 0.4, z: -0.45, yaw: 180 },
    { id: 'bahn3', part: 'schiene', x: -0.15, y: 0.35, z: -0.45, yaw: 180 },
    { id: 'bahn4', part: 'schiene', x: -0.45, y: 0.3, z: -0.45, yaw: 180 },
    { id: 'bahn5', part: 'schiene', x: -0.75, y: 0.25, z: -0.45, yaw: 180 },
    { id: 'bahn6', part: 'kurve', x: -1.05, y: 0.2, z: -0.45, yaw: 180, params: { richtung: 'links' } },
    { id: 'bahn7', part: 'kurve', x: -1.05, y: 0.15, z: -0.15, yaw: 270, params: { richtung: 'links' } },
    ...wall,
    { id: 'reihe1', part: 'dominoreihe', x: 0.35, y: 0, z: -0.15, yaw: 0 },
    { id: 'reihe2', part: 'dominoreihe', x: 0.65, y: 0, z: -0.15, yaw: 0 },
    { id: 'kurve1', part: 'dominokurve', x: 0.95, y: 0, z: -0.15, yaw: 0, params: { richtung: 'rechts' } },
    { id: 'reihe3', part: 'dominoreihe', x: 0.95, y: 0, z: 0.15, yaw: 270 },
    { id: 'kurve2', part: 'dominokurve', x: 0.95, y: 0, z: 0.45, yaw: 270, params: { richtung: 'rechts' } },
    { id: 'auto', part: 'aufziehauto', x: 0.65, y: 0, z: 0.45, yaw: 180 },
    { id: 'glocke', part: 'glocke', x: -0.25, y: 0, z: 0.45, yaw: 0 },
    // Keeps the ball on its own side when the bellows deflect it.
    { id: 'zaun1', part: 'bande', x: -0.15, y: 0, z: 0.3, yaw: 90 },
    { id: 'zaun2', part: 'bande', x: -0.45, y: 0, z: 0.3, yaw: 90 },
  ],
  inventory: [{ part: 'schiene', count: 1 }, { part: 'blasebalg', count: 1 }],
  solution: [
    { part: 'schiene', x: -0.75, y: 0.1, z: -0.15, yaw: 0 },
    { part: 'blasebalg', x: -0.5, y: 0, z: -0.15, yaw: 0 },
  ],
  hints: [
    'Die Stahlkugel ist zu dick für die Ritze zwischen den Holzklötzen. Etwas anderes passt hindurch, das man nicht einmal sieht.',
    'Der Blasebalg pustet, wenn die Stahlkugel über ihn rollt. Seine Düse muss genau auf die Ritze zeigen.',
    'Häng die Schiene an das Ende der Bahn. Direkt dahinter steht der Blasebalg auf dem Tisch und zeigt mit der Düse zur Ritze.',
  ],
  parParts: 2, timeout: 12,
  camera: { target: [0, 0.12, 0], azimuth: -30, polar: 50, distance: 2.6 },
};
