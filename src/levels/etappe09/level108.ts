import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: the counterpart of 101. Three guests keep the same cable alive, and the barrier opens only when the last one has left. The fist sends
 * the bowling ball off its plate, right into the light of the photocell. The marble has to be pushed by something heavier: an equal ball
 * would just take its seat (105).
 */
export const level108: LevelDef = {
  n: 108, world: 'labor', title: 'Der letzte Gast',
  goalText: 'Schalte die Lampe ein.',
  story: 'Im Gasthaus geht das große Licht erst an, wenn der letzte Gast gegangen ist. Gestern saß einer bis halb zwei. Er war hell genug.',
  goal: [{ part: 'lampe', state: 'on' }],
  fixed: [
    { id: 'band', part: 'foerderband', x: -1.0, y: 0.05, z: -0.1, yaw: 270, params: { channel: 'gruen', dauer: true } },
    { id: 'startkugel', part: 'murmel', x: -1.0, y: 0.15, z: -0.25, yaw: 0 },
    { id: 'kurve', part: 'kurve', x: -1.0, y: 0, z: 0.35, yaw: 270, params: { richtung: 'links' } },
    // First guest: the bowling ball. Second guest: the light
    { id: 'platte1', part: 'druckplatte', x: 0.25, y: 0, z: 0.35, yaw: 0, params: { channel: 'rot', gewicht: 3 } },
    { id: 'gast1', part: 'bowlingkugel', x: 0.25, y: 0, z: 0.35, yaw: 0 },
    { id: 'laser', part: 'laser', x: 0.5, y: 0, z: 0.55, yaw: 90, params: { channel: 'rot', dauer: true } },
    { id: 'zelle', part: 'fotozelle', x: 0.5, y: 0, z: 0.1, yaw: 90, params: { channel: 'rot', bei: 'licht' } },
    // It stops the ball right in the beam, and the outstretched fist keeps the ball from rolling back out. No closer to the plate: a glove set
    // down in the beam would lift the ball off its plate at the start, and all three guests would be gone at once
    { id: 'podest', part: 'podest', x: 0.75, y: 0, z: 0.35, yaw: 90, params: { hoehe: 0.1 } },
    // Third guest: a marble
    { id: 'rampe', part: 'rampe', x: -0.45, y: 0, z: -0.45, yaw: 0, params: { groesse: 'gross' } },
    { id: 'platte2', part: 'druckplatte', x: 0.15, y: 0, z: -0.45, yaw: 0, params: { channel: 'rot', gewicht: 0.2 } },
    { id: 'gast2', part: 'murmel', x: 0.15, y: 0, z: -0.45, yaw: 0 },
    { id: 'relais', part: 'relais', x: -0.15, y: 0, z: -0.05, yaw: 0, params: { a: 'rot', b: 'blau', ausgang: 'gelb', art: 'nicht' } },
    { id: 'lampe', part: 'lampe', x: 0.2, y: 0, z: -0.05, yaw: 0, params: { channel: 'gelb' } },
  ],
  inventory: [{ part: 'boxhandschuh', count: 1 }, { part: 'stahlkugel', count: 1 }, { part: 'murmel', count: 1 }],
  solution: [
    { part: 'boxhandschuh', x: -0.05, y: 0, z: 0.35, yaw: 0 },
    { part: 'stahlkugel', x: -0.65, y: 0.25, z: -0.45, yaw: 0 },
  ],
  hints: [
    'Die Schranke im Relais bleibt zu, solange noch jemand Strom auf das rote Kabel gibt. Zähl nach: Es sind drei Gäste, zwei Kugeln und ein Lichtstrahl.',
    'Die Bowlingkugel rollt nach einem kräftigen Stoß genau in den Lichtstrahl. Die Murmel weicht nur, wenn etwas Schwereres kommt. Eine zweite Murmel würde sich bloß auf ihren Platz legen.',
    'Stell den Boxhandschuh zwischen die Kurve und die Bowlingkugel, eine Handbreit vor die Kugel. Leg die Stahlkugel oben auf die Rampe.',
  ],
  parParts: 2,
  camera: { target: [0, 0.12, 0], azimuth: -6, polar: 46, distance: 2.5 },
  timeout: 12,
};
