import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: a marble is too light for the bellows unless it falls far enough in one go. The curve takes it off the stairs,
 * right from the top step.
 * Trap: hopping down the stairs it falls just as far, but in four small portions, and the bellows only sigh.
 */
export const level32: LevelDef = {
  n: 32, world: 'dachboden', title: 'Tief genug',
  goalText: 'Bring die Lampe zum Leuchten.',
  story: 'Hier springen die Kinder vom Deich in den Sand. Wer ganz oben losspringt, landet laut. Wer die Treppe nimmt, kommt auch unten an, nur hört es keiner.',
  goal: [{ part: 'lampe', state: 'done' }],
  fixed: [
    { id: 'murmel', part: 'murmel', x: -1.05, y: 0.45, z: -0.3, yaw: 0 },
    { id: 'bahn', part: 'foerderband', x: -0.85, y: 0.35, z: -0.3, yaw: 0, params: { dauer: true } },
    { id: 'treppe1', part: 'podest', x: -0.5, y: 0, z: -0.3, yaw: 90, params: { hoehe: 0.4 } },
    { id: 'treppe2', part: 'podest', x: -0.3, y: 0, z: -0.3, yaw: 90, params: { hoehe: 0.3 } },
    { id: 'treppe3', part: 'podest', x: -0.1, y: 0, z: -0.3, yaw: 90, params: { hoehe: 0.2 } },
    { id: 'treppe4', part: 'podest', x: 0.1, y: 0, z: -0.3, yaw: 90, params: { hoehe: 0.1 } },
    { id: 'gummiball', part: 'gummiball', x: -0.15, y: 0, z: 0.05, yaw: 0 },
    // Up here only the wind gets the ball, not a marble that wanders by.
    { id: 'rampe', part: 'rampe', x: 0.2, y: 0, z: 0.05, yaw: 180, params: { groesse: 'klein' } },
    { id: 'podest', part: 'podest', x: 0.5, y: 0, z: 0.05, yaw: 0, params: { hoehe: 0.1 } },
    { id: 'schalter1', part: 'schalter', x: 0.5, y: 0.1, z: 0.05, yaw: 0, params: { channel: 'rot' } },
    { id: 'toaster', part: 'toaster', x: 0.85, y: 0, z: -0.3, yaw: 270, params: { channel: 'rot', wurf: 'vorn' } },
    { id: 'stahlkugel', part: 'stahlkugel', x: 0.85, y: 0.2, z: -0.3, yaw: 0 },
    { id: 'balg', part: 'blasebalg', x: 0.85, y: 0, z: 0.3, yaw: 180 },
    { id: 'reihe1', part: 'dominoreihe', x: 0.35, y: 0, z: 0.3, yaw: 180 },
    { id: 'reihe2', part: 'dominoreihe', x: 0.05, y: 0, z: 0.3, yaw: 180 },
    // Otherwise a marble that is pushed off the stairs sideways would run into the row.
    { id: 'zaun1', part: 'bande', x: 0.25, y: 0, z: 0.2, yaw: 90 },
    { id: 'zaun2', part: 'bande', x: -0.05, y: 0, z: 0.2, yaw: 90 },
    { id: 'schalter2', part: 'schalter', x: -0.15, y: 0, z: 0.3, yaw: 180, params: { channel: 'blau' } },
    { id: 'lampe', part: 'lampe', x: -0.45, y: 0, z: 0.4, yaw: 0, params: { channel: 'blau' } },
  ],
  inventory: [{ part: 'kurve', count: 1, params: { richtung: 'rechts' } }, { part: 'blasebalg', count: 1 }],
  solution: [
    { part: 'kurve', x: -0.45, y: 0.4, z: -0.3, yaw: 0, params: { richtung: 'rechts' } },
    { part: 'blasebalg', x: -0.45, y: 0, z: 0.05, yaw: 0 },
  ],
  hints: [
    'Dem Blasebalg ist die Murmel zu leicht, außer sie fällt tief. Auf der Treppe fällt sie viermal, aber jedes Mal nur ein kleines Stück.',
    'Die Murmel soll gleich oben von der Treppe herunter, zur Seite. Was dort unten steht, bekommt den ganzen Sturz ab.',
    'Die Kurve kommt auf die oberste Stufe, an das Ende der Schiene. Der Blasebalg steht darunter auf dem Tisch, eine Handbreit vor der Treppe, und zeigt auf den Gummiball.',
  ],
  parParts: 2, timeout: 14,
  camera: { target: [0, 0.15, 0], azimuth: 15, polar: 52, distance: 2.6 },
};
