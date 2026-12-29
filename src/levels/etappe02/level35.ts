import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: a marble is too light for the bellows, so it can sit on them and wait. When the steel ball drops, the lid turns
 * into a slide, and both go down backwards into the basket.
 * Trap: the marble next to the basket or on the podium stays where it is; with the nozzle to the front they leave the
 * wrong way.
 */
export const level35: LevelDef = {
  n: 35, world: 'dachboden', title: 'Sitzenbleiber',
  goalText: 'Bring beide Kugeln in den Korb.',
  story: 'Im Strandgras hat sich eine Klette an meinen Strumpf gehängt. Sie ist bis ins Hotel mitgefahren und erst beim Abendessen abgefallen. Man muss nur warten, bis jemand vorbeikommt.',
  goal: [{ part: 'korb', state: 'done' }],
  fixed: [
    { id: 'band1', part: 'foerderband', x: -0.95, y: 0.1, z: 0.35, yaw: 0, params: { dauer: true } },
    { id: 'band2', part: 'foerderband', x: -0.45, y: 0.1, z: 0.35, yaw: 0, params: { dauer: true } },
    { id: 'stein', part: 'domino', x: -1.05, y: 0.2, z: 0.35, yaw: 0 },
    { id: 'reihe', part: 'dominoreihe', x: 0.05, y: 0, z: 0.35, yaw: 0 },
    { id: 'schalter', part: 'schalter', x: 0.3, y: 0, z: 0.35, yaw: 0, params: { channel: 'rot' } },
    { id: 'hocker', part: 'podest', x: 0.4, y: 0, z: -0.45, yaw: 90, params: { hoehe: 0.2 } },
    { id: 'magnet', part: 'magnet', x: 0.4, y: 0.2, z: -0.2, yaw: 0, params: { channel: 'rot', ruhe: 'an' } },
    { id: 'stahlkugel', part: 'stahlkugel', x: 0.4, y: 0.55, z: -0.2, yaw: 0 },
    { id: 'podest', part: 'podest', x: 0.4, y: 0, z: -0.2, yaw: 0, params: { hoehe: 0.2 } },
    { id: 'wand1', part: 'bande', x: 0.3, y: 0.25, z: -0.2, yaw: 0 },
    { id: 'wand2', part: 'bande', x: 0.5, y: 0.25, z: -0.2, yaw: 0 },
    { id: 'korb', part: 'korb', x: 0.4, y: 0, z: 0.05, yaw: 0, params: { anzahl: 2 } },
  ],
  inventory: [{ part: 'murmel', count: 1 }, { part: 'blasebalg', count: 1 }],
  solution: [
    { part: 'blasebalg', x: 0.4, y: 0.2, z: -0.2, yaw: 90 },
    { part: 'murmel', x: 0.4, y: 0.3, z: -0.2, yaw: 0 },
  ],
  hints: [
    'Die Stahlkugel kommt von allein herunter. Die Murmel braucht einen Platz, an dem sie auf sie warten kann.',
    'Fällt etwas Schweres auf den Blasebalg, klappt sein Deckel nach hinten herunter und wird zur Rutsche. Die Murmel allein ist dafür zu leicht.',
    'Der Blasebalg kommt auf das Podest unter den Magneten, die Düse zeigt vom Korb weg. Die Murmel legst du mitten auf seinen Deckel.',
  ],
  parParts: 2, timeout: 14,
  camera: { target: [0, 0.2, 0], azimuth: 6, polar: 55, distance: 2.6 },
};
