import type { LevelDef } from '../sim/types.ts';

export const level15: LevelDef = {
  n: 15, world: 'labor', title: 'Kurze Lunte',
  goalText: 'Bring die Lampe zum Leuchten.',
  story: 'Zündschnur ist teuer, deshalb ist meine kurz. Die Nachbarn hätten für eine längere gesammelt.',
  goal: [{ part: 'lampe', state: 'done' }],
  fixed: [
    { id: 'startrampe', part: 'rampe', x: -1.05, y: 0, z: 0.4, yaw: 90, params: { groesse: 'klein' } },
    { id: 'startkugel', part: 'stahlkugel', x: -1.05, y: 0.1, z: 0.5, yaw: 0 },
    { id: 'streichholz', part: 'streichholz', x: -1.05, y: 0, z: 0, yaw: 0 },
    { id: 'klotz', part: 'klotz', x: -0.8, y: 0, z: 0, yaw: 0 },
    { id: 'gewicht', part: 'haengegewicht', x: -0.8, y: 0, z: -0.45, yaw: 0 },
    { id: 'wippe', part: 'wippe', x: -0.4, y: 0, z: -0.45, yaw: 0 },
    { id: 'murmel', part: 'murmel', x: -0.15, y: 0.05, z: -0.45, yaw: 0 },
    { id: 'band', part: 'foerderband', x: 0.5, y: 0.2, z: -0.45, yaw: 0, params: { channel: 'rot', dauer: false } },
    { id: 'kurve', part: 'kurve', x: 0.9, y: 0.1, z: -0.45, yaw: 0, params: { richtung: 'rechts' } },
    { id: 'schiene1', part: 'schiene', x: 0.9, y: 0.05, z: -0.15, yaw: 270 },
    { id: 'schiene2', part: 'schiene', x: 0.9, y: 0, z: 0.15, yaw: 270 },
    { id: 'schalter2', part: 'schalter', x: 0.9, y: 0, z: 0.4, yaw: 270, params: { channel: 'gelb' } },
    { id: 'turm', part: 'podest', x: 0.65, y: 0, z: 0.45, yaw: 0, params: { hoehe: 0.3 } },
    { id: 'schalter', part: 'schalter', x: 0.6, y: 0.3, z: 0.45, yaw: 0, params: { channel: 'rot' } },
    { id: 'lampe', part: 'lampe', x: 1.15, y: 0, z: 0.2, yaw: 0, params: { channel: 'gelb' } },
  ],
  inventory: [
    { part: 'zuendschnur', count: 3 }, { part: 'zuendschnurkurve', count: 1 }, { part: 'kanone', count: 1, preset: { winkel: 15 } },
  ],
  solution: [
    { part: 'zuendschnur', x: -0.95, y: 0, z: 0.05, yaw: 90 },
    { part: 'zuendschnur', x: -0.95, y: 0, z: -0.25, yaw: 90 },
    { part: 'zuendschnurkurve', x: -0.95, y: 0, z: 0.35, yaw: 270, params: { richtung: 'links' } },
    { part: 'zuendschnur', x: -0.6, y: 0, z: 0.4, yaw: 0 },
    { part: 'kanone', x: -0.3, y: 0, z: 0.45, yaw: 0, params: { winkel: 30 } },
  ],
  hints: [
    'Ein Streichholz, zwei Aufgaben. Eine Zündschnur brennt immer in beide Richtungen.',
    'Nach hinten zum Seil, nach vorn zur Kanone. Der rote Schalter steht hoch: Flach trifft die Kugel das Podest, steil fliegt sie darüber hinweg.',
    'Zwei Schnüre hintereinander, vom Seil am Streichholzkopf vorbei nach vorn. Dann die Kurve nach rechts und die dritte Schnur. Die Kanone steht auf 30 Grad, in einer Linie mit dem roten Schalter.',
  ],
  parParts: 4,
  camera: { target: [0, 0.12, 0], azimuth: 12, polar: 54, distance: 2.5 },
};
