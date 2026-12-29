import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: lit here, banged there. The firecracker has to be alight at the very moment the toaster throws it, so the fuse is a clock.
 * Trap: the straight fuse is too short, it bangs in the toaster; with both spare pieces it is too long, it flies off cold.
 */
export const level48: LevelDef = {
  n: 48, world: 'kueche', title: 'Popcorn',
  goalText: 'Läute die Glocke oben auf dem Schrank.',
  story: 'Auf dem Jahrmarkt platzt der Mais in der Pfanne. Ich hätte ihn lieber in der Luft gehabt. Alles eine Frage der Schnur.',
  goal: [{ part: 'glocke', state: 'done' }],
  fixed: [
    // The clock, in front: a marble rolls to the alarm clock, which switches the toaster on five seconds later. The fuse,
    // the candles and the bell stand further back, so that an upright window shows them side by side from the short end.
    { id: 'rampe', part: 'rampe', x: -1.05, y: 0, z: 0.45, yaw: 0, params: { groesse: 'klein' } },
    { id: 'kugel', part: 'stahlkugel', x: -1.15, y: 0.1, z: 0.45, yaw: 0 },
    { id: 'wecker', part: 'wecker', x: -0.4, y: 0, z: 0.45, yaw: 0, params: { sekunden: 5, ausgang: 'rot', channel: 'gelb' } },
    // The fuse: from the match up to the toaster, with a gap in the middle
    { id: 'rampe2', part: 'rampe', x: -1.05, y: 0, z: -0.2, yaw: 0, params: { groesse: 'klein' } },
    { id: 'murmel', part: 'murmel', x: -1.15, y: 0.1, z: -0.2, yaw: 0 },
    { id: 'zuender', part: 'streichholz', x: -0.8, y: 0, z: -0.2, yaw: 0 },
    { id: 'k1', part: 'kerze', x: -0.05, y: 0, z: -0.2, yaw: 0, params: { an: false } },
    { id: 'sockel', part: 'klotz', x: 0.05, y: 0, z: -0.2, yaw: 0 },
    { id: 'k2', part: 'kerze', x: 0.05, y: 0.1, z: -0.2, yaw: 0, params: { an: false } },
    { id: 'toaster', part: 'toaster', x: 0.25, y: 0, z: -0.2, yaw: 0, params: { channel: 'rot', wurf: 'vorn' } },
    { id: 'frosch', part: 'knallfrosch', x: 0.15, y: 0.2, z: -0.2, yaw: 0 },
    // The cupboard: too high for every fuse
    { id: 'schrank1', part: 'podest', x: 0.7, y: 0, z: -0.2, yaw: 0, params: { hoehe: 0.3 } },
    { id: 'schrank2', part: 'podest', x: 1, y: 0, z: -0.2, yaw: 0, params: { hoehe: 0.3 } },
    { id: 'reihe', part: 'dominoreihe', x: 0.9, y: 0.3, z: -0.2, yaw: 0 },
    { id: 'glocke', part: 'glocke', x: 1.1, y: 0.3, z: -0.2, yaw: 0 },
  ],
  inventory: [{ part: 'zuendschnur', count: 2 }, { part: 'zuendschnurkurve', count: 4 }],
  solution: [
    { part: 'zuendschnurkurve', x: -0.55, y: 0, z: -0.2, yaw: 0, params: { richtung: 'links' } },
    { part: 'zuendschnurkurve', x: -0.55, y: 0, z: -0.5, yaw: 90, params: { richtung: 'rechts' } },
    { part: 'zuendschnurkurve', x: -0.25, y: 0, z: -0.5, yaw: 0, params: { richtung: 'rechts' } },
    { part: 'zuendschnurkurve', x: -0.25, y: 0, z: -0.2, yaw: 270, params: { richtung: 'links' } },
  ],
  hints: [
    'Kalt fliegt der Knallfrosch auf den Schrank und bleibt liegen. Zu früh angezündet, knallt er im Toaster. Er muss brennen, wenn er abspringt.',
    'Die Zündschnur ist deine Uhr. Geradeaus ist sie zu schnell, mit allen Stücken zu langsam.',
    'Nimm nur die vier Kurven und leg damit einen Bogen: erst nach hinten, dann hinüber, wieder nach vorn und in die alte Richtung bis zur ersten Kerze.',
  ],
  parParts: 4, timeout: 16,
  camera: { target: [0.05, 0.2, 0], azimuth: -8, polar: 60, distance: 2.6 },
};
