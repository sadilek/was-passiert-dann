import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: light that keeps itself alive. The ball rolls across the plate in a quarter of a second, far too short for the belts.
 * A laser and a photocell on the same red cable hold each other on: light makes current makes light. The bowling ball
 * crosses the table afterwards and puts everything out again if the two look at each other across its path.
 */
export const level53: LevelDef = {
  n: 53, world: 'labor', title: 'Treppenlicht',
  goalText: 'Bring die Glocke zum Läuten.',
  story: 'Im Treppenhaus geht hier das Licht aus, bevor man oben ist. Ich habe ihm beigebracht, auf sich selbst aufzupassen. Seitdem brennt es Tag und Nacht.',
  goal: [{ part: 'glocke', state: 'done' }],
  fixed: [
    { id: 'startrampe', part: 'rampe', x: -0.95, y: 0, z: 0.4, yaw: 0, params: { groesse: 'gross' } },
    { id: 'startkugel', part: 'bowlingkugel', x: -1.15, y: 0.25, z: 0.4, yaw: 0 },
    { id: 'platte', part: 'druckplatte', x: -0.5, y: 0, z: 0.4, yaw: 0, params: { channel: 'rot', gewicht: 1 } },
    { id: 'bande', part: 'bande', x: 0.35, y: 0, z: 0.4, yaw: 135 },
    // The last belt waits for the ball: whoever wedges it on the plate has red current for ever, but never gets this far. The ball only
    // brushes the switch and rolls off the table: thrown back, it could be caught on the plate after all
    { id: 'schalter', part: 'schalter', x: 0.35, y: 0, z: -0.5, yaw: 90, params: { channel: 'blau' } },
    // The slow way: three belts, a curve (missing), stairs down to the bell
    { id: 'band1', part: 'foerderband', x: -0.75, y: 0.3, z: -0.25, yaw: 0, params: { channel: 'rot', dauer: false } },
    { id: 'band2', part: 'foerderband', x: -0.25, y: 0.3, z: -0.25, yaw: 0, params: { channel: 'rot', dauer: false } },
    { id: 'band3', part: 'foerderband', x: 0.25, y: 0.3, z: -0.25, yaw: 0, params: { channel: 'blau', dauer: false } },
    { id: 'murmel', part: 'murmel', x: -0.75, y: 0.4, z: -0.25, yaw: 0 },
    { id: 'stufe1', part: 'podest', x: 0.65, y: 0, z: -0.05, yaw: 0, params: { hoehe: 0.3 } },
    { id: 'stufe2', part: 'podest', x: 0.65, y: 0, z: 0.15, yaw: 0, params: { hoehe: 0.2 } },
    { id: 'stufe3', part: 'podest', x: 0.65, y: 0, z: 0.35, yaw: 0, params: { hoehe: 0.1 } },
    { id: 'glocke', part: 'glocke', x: 0.65, y: 0, z: 0.55, yaw: 0 },
  ],
  inventory: [
    { part: 'laser', count: 1, params: { channel: 'rot', dauer: false } },
    { part: 'fotozelle', count: 1, params: { channel: 'rot', bei: 'licht' } },
    { part: 'kurve', count: 1 },
  ],
  solution: [
    { part: 'laser', x: -0.75, y: 0, z: 0.05, yaw: 0, params: { channel: 'rot', dauer: false } },
    { part: 'fotozelle', x: 0, y: 0, z: 0.05, yaw: 0, params: { channel: 'rot', bei: 'licht' } },
    { part: 'kurve', x: 0.65, y: 0.35, z: -0.25, yaw: 0, params: { richtung: 'rechts' } },
  ],
  hints: [
    'Die Kugel ist zu schnell für die Druckplatte, und die Bänder zucken nur. Wer kann den roten Strom noch machen, wenn sie weg ist?',
    'Die Fotozelle macht aus Licht Strom, der Laser aus Strom Licht. Beide hängen am roten Kabel. Sie müssen sich nur ansehen, und niemand darf dazwischen laufen.',
    'Stell den Laser links vor die Bänder, die Öffnung nach rechts. Die Fotozelle kommt ihm gegenüber, das Fenster zum Laser, noch links von der Bahn der großen Kugel. Die Kurve hängt am Ende der Bänder auf 35 cm und führt nach vorn auf die Treppe.',
  ],
  parParts: 3,
  camera: { target: [-0.1, 0.15, 0], azimuth: 14, polar: 52, distance: 2.5 },
  timeout: 14,
};
