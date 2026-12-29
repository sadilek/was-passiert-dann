import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: one marble does two errands. After the first it is sent back to the lift, and the points remember that it has been there.
 * Trap: from the plate straight to the bell; that one stands too high for anything that rolls on the table.
 */
export const level76: LevelDef = {
  n: 76, world: 'werkstatt', title: 'Rundfahrt',
  goalText: 'Schalte das Grammophon ein und läute die Glocke.',
  story: 'Ich bin mit der Straßenbahn im Kreis gefahren. Nach einer Stunde stand ich wieder am Anfang. Beim zweiten Mal bin ich woanders ausgestiegen.',
  goal: [{ part: 'grammophon', state: 'done' }, { part: 'glocke', state: 'done' }],
  fixed: [
    { id: 'aufzug', part: 'paternoster', x: 0, y: 0, z: 0.1, yaw: 0 },
    { id: 'band', part: 'foerderband', x: -0.45, y: 0, z: 0.1, yaw: 0, params: { dauer: true } },
    { id: 'murmel', part: 'murmel', x: -0.35, y: 0.1, z: 0.1, yaw: 0 },
    { id: 'bogenh', part: 'kurve', x: 0.25, y: 0.4, z: -0.2, yaw: 90, params: { richtung: 'links' } },
    { id: 'rampe', part: 'rampe', x: -0.15, y: 0.15, z: -0.2, yaw: 180, params: { groesse: 'gross' } },
    { id: 'bahn', part: 'schiene', x: -0.55, y: 0.1, z: -0.2, yaw: 180 },
    { id: 'buehne1', part: 'podest', x: -0.95, y: 0, z: -0.2, yaw: 90, params: { hoehe: 0.1 } },
    { id: 'buehne0', part: 'podest', x: -0.75, y: 0, z: -0.2, yaw: 90, params: { hoehe: 0.1 } },
    { id: 'buehne2', part: 'podest', x: -1.15, y: 0, z: -0.2, yaw: 90, params: { hoehe: 0.1 } },
    { id: 'buehne3', part: 'podest', x: -0.85, y: 0, z: 0.1, yaw: 0, params: { hoehe: 0.1 } },
    { id: 'buehne4', part: 'podest', x: -1.1, y: 0, z: 0.1, yaw: 90, params: { hoehe: 0.1 } },
    { id: 'platte', part: 'druckplatte', x: -0.8, y: 0.1, z: -0.2, yaw: 0, params: { channel: 'rot', gewicht: 0.2 } },
    { id: 'grammophon', part: 'grammophon', x: -0.8, y: 0, z: -0.5, yaw: 0, params: { channel: 'rot' } },
    { id: 'bogenv', part: 'kurve', x: 0.25, y: 0.4, z: 0.4, yaw: 270, params: { richtung: 'links' } },
    { id: 'turm', part: 'podest', x: 0.55, y: 0, z: 0.4, yaw: 0, params: { hoehe: 0.4 } },
    { id: 'glocke', part: 'glocke', x: 0.6, y: 0.4, z: 0.4, yaw: 0 },
  ],
  inventory: [{ part: 'weiche', count: 1, params: { start: 'links' } }, { part: 'bande', count: 2 }, { part: 'kurve', count: 1, params: { richtung: 'rechts' } }],
  solution: [
    { part: 'weiche', x: 0.25, y: 0.45, z: 0.1, yaw: 0, params: { start: 'links' } },
    { part: 'bande', x: -1.05, y: 0.1, z: -0.2, yaw: 135 },
    { part: 'bande', x: -1.0, y: 0.1, z: 0.15, yaw: 45 },
  ],
  hints: [
    'Es gibt nur eine Murmel, aber zwei Ziele. Nach dem ersten muss sie noch einmal von vorn anfangen.',
    'Eine Weiche schickt die Murmel beim ersten Mal auf die eine Seite und beim zweiten Mal auf die andere. Dafür muss die Murmel wieder zum Förderband zurück.',
    'Die Weiche kommt oben an den Ausgang des Paternosters. Die beiden Banden stellst du auf die niedrigen Podeste, schräg in die beiden Ecken. Dort prallt die Murmel zweimal ab und rollt zurück aufs Förderband.',
  ],
  parParts: 3, timeout: 20,
  camera: { target: [0, 0.2, 0], azimuth: 36, polar: 46, distance: 2.6 },
};
