import type { LevelDef, Placement } from '../../sim/types.ts';

/** Three steps down: the pulleys stand 20, 10 and 0 cm high, so that every load rolls into the next upper basket. */
const steps: Placement[] = [
  { id: 'stufe1', part: 'podest', x: -0.75, y: 0, z: -0.45, yaw: 90, params: { hoehe: 0.2 } },
  { id: 'stufe2', part: 'podest', x: -0.5, y: 0, z: -0.45, yaw: 90, params: { hoehe: 0.2 } },
  { id: 'stufe3', part: 'podest', x: -0.25, y: 0, z: -0.05, yaw: 0, params: { hoehe: 0.1 } },
  { id: 'stufe4', part: 'podest', x: -0.25, y: 0, z: 0.2, yaw: 0, params: { hoehe: 0.1 } },
];

/**
 * Idea: a pulley compares two weights and nothing else, so every ball can lift the next lighter one, all the way down
 * from the bowling ball to the rubber ball.
 * Trap: two balls swapped, and one of the scales does not stir. The rail ends hang over the upper baskets, so that nobody
 * starts the chain in the middle.
 */
export const level38: LevelDef = {
  n: 38, world: 'dachboden', title: 'Eins leichter',
  goalText: 'Läute die Glocke auf dem hohen Podest.',
  story: 'Auf dem Fischmarkt stand eine alte Waage ohne Zahlen. Die Händlerin wusste trotzdem von jedem Fisch, wo er hingehört. Sie hat einfach immer zwei verglichen.',
  goal: [{ part: 'glocke', state: 'done' }],
  fixed: [
    ...steps,
    { id: 'zug1', part: 'flaschenzug', x: -0.75, y: 0.2, z: -0.45, yaw: 0 },
    { id: 'bogen1', part: 'kurve', x: -0.25, y: 0.55, z: -0.45, yaw: 0, params: { richtung: 'rechts' } },
    { id: 'zug2', part: 'flaschenzug', x: -0.25, y: 0.1, z: -0.05, yaw: 270 },
    { id: 'bogen2', part: 'kurve', x: -0.25, y: 0.45, z: 0.45, yaw: 270, params: { richtung: 'links' } },
    { id: 'zug3', part: 'flaschenzug', x: 0.15, y: 0, z: 0.45, yaw: 0 },
    { id: 'podest1', part: 'podest', x: 0.65, y: 0, z: 0.45, yaw: 0, params: { hoehe: 0.4 } },
    { id: 'podest2', part: 'podest', x: 0.95, y: 0, z: 0.45, yaw: 0, params: { hoehe: 0.4 } },
    { id: 'glocke', part: 'glocke', x: 1.0, y: 0.4, z: 0.45, yaw: 0 },
  ],
  inventory: [{ part: 'gummiball', count: 1 }, { part: 'bowlingkugel', count: 1 }, { part: 'murmel', count: 1 }, { part: 'stahlkugel', count: 1 }],
  solution: [
    { part: 'bowlingkugel', x: -1.0, y: 0.6, z: -0.45, yaw: 0 },
    { part: 'stahlkugel', x: -0.5, y: 0.25, z: -0.45, yaw: 0 },
    { part: 'murmel', x: -0.25, y: 0.15, z: 0.2, yaw: 0 },
    { part: 'gummiball', x: 0.4, y: 0.05, z: 0.45, yaw: 0 },
  ],
  hints: [
    'Ein Flaschenzug hebt nur, was leichter ist als die andere Seite. Vergleich immer zwei Kugeln.',
    'Was oben herausrollt, fällt in den nächsten Flaschenzug. Dort muss es wieder das Schwerere sein.',
    'Die Bowlingkugel kommt in den oberen Korb ganz links. In die unteren Körbe legst du der Reihe nach die Stahlkugel, die Murmel und den Gummiball.',
  ],
  parParts: 4, timeout: 14,
  camera: { target: [-0.05, 0.32, 0], azimuth: -52, polar: 60, distance: 2.7 },
};
