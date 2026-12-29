import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: the relief. The laser burns only as long as somebody sits on its plate, but the mirror needs somebody who comes rolling: the guard cannot
 * do both. A ball of the same weight takes the seat and sends the old one on its way. Too heavy: both roll off and the light goes out. Too
 * light: it bounces off. The way to the mirror is the bare table, a ball laid out there stays where it is.
 */
export const level105: LevelDef = {
  n: 105, world: 'labor', title: 'Wachablösung',
  goalText: 'Schalte die Lampe ein und läute die Glocke.',
  story: 'Vor dem Palast steht eine Wache und darf erst gehen, wenn die nächste kommt. Ich habe gefragt, wer der Erste war. Das weiß keiner mehr.',
  goal: [{ part: 'lampe', state: 'on' }, { part: 'glocke', state: 'done' }],
  fixed: [
    // Front post, glass: the light finds the photocell
    { id: 'rampe1', part: 'rampe', x: -0.95, y: 0, z: 0.35, yaw: 0, params: { groesse: 'gross' } },
    { id: 'platte1', part: 'druckplatte', x: -0.5, y: 0, z: 0.35, yaw: 0, params: { channel: 'rot', gewicht: 0.2 } },
    { id: 'wache1', part: 'murmel', x: -0.5, y: 0, z: 0.35, yaw: 0 },
    { id: 'drehspiegel1', part: 'drehspiegel', x: 0.3, y: 0, z: 0.35, yaw: 315, params: { channel: 'gelb' } },
    { id: 'laser1', part: 'laser', x: 1, y: 0, z: 0.35, yaw: 180, params: { channel: 'rot', dauer: false } },
    { id: 'zelle', part: 'fotozelle', x: 0.3, y: 0, z: 0, yaw: 90, params: { channel: 'gruen', bei: 'licht' } },
    { id: 'lampe', part: 'lampe', x: 0.7, y: 0, z: 0, yaw: 0, params: { channel: 'gruen' } },
    // Rear post, steel, the other way round: the light finds the rope of the weight. The way is shorter than in front, steel loses more in the push
    { id: 'rampe2', part: 'rampe', x: 0.8, y: 0, z: -0.35, yaw: 180, params: { groesse: 'gross' } },
    { id: 'platte2', part: 'druckplatte', x: 0.35, y: 0, z: -0.35, yaw: 0, params: { channel: 'blau', gewicht: 1 } },
    { id: 'wache2', part: 'stahlkugel', x: 0.35, y: 0, z: -0.35, yaw: 0 },
    { id: 'drehspiegel2', part: 'drehspiegel', x: -0.35, y: 0, z: -0.35, yaw: 135, params: { channel: 'gelb' } },
    { id: 'laser2', part: 'laser', x: -1, y: 0, z: -0.35, yaw: 0, params: { channel: 'blau', dauer: false } },
    { id: 'gewicht', part: 'haengegewicht', x: -0.45, y: 0, z: 0, yaw: 180 },
    { id: 'glocke', part: 'glocke', x: -0.6, y: 0, z: 0, yaw: 0 },
  ],
  inventory: [{ part: 'murmel', count: 2 }, { part: 'stahlkugel', count: 1 }],
  solution: [
    { part: 'murmel', x: -1.15, y: 0.25, z: 0.35, yaw: 0 },
    { part: 'stahlkugel', x: 1, y: 0.25, z: -0.35, yaw: 0 },
  ],
  hints: [
    'Jeder Laser brennt nur, solange auf seiner Druckplatte eine Wache sitzt. Den Drehspiegel dreht aber nur, wer gegen ihn rollt. Beides zugleich kann keiner.',
    'Stößt eine Kugel gegen eine genauso schwere, bleibt sie liegen, und die alte rollt weiter. Ist die neue zu schwer, rollen beide davon. Ist sie zu leicht, prallt sie ab.',
    'Leg eine Murmel oben auf die vordere Rampe, denn dort sitzt eine Murmel. Die Stahlkugel kommt oben auf die hintere Rampe.',
  ],
  parParts: 2,
  camera: { target: [0, 0.12, 0], azimuth: 0, polar: 46, distance: 2.45 },
  timeout: 14,
};
