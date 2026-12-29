import type { LevelDef } from '../sim/types.ts';

/**
 * Idea: a detour is time. The plate powers the laser only while the ball rolls across it. At that very moment the one gap in
 * the parade of dominoes has to pass the beam. The straight way is about half a second too fast, only the long way round
 * the front of the table arrives with the gap. The bell makes sure that the ball leaves the plate forwards.
 */
export const level19: LevelDef = {
  n: 19, world: 'sternwarte', title: 'Im Gleichtakt',
  goalText: 'Läute die Glocke und weck den Roboter.',
  story: 'In der Parade fehlt seit Jahren ein Stück. Erst war es mir peinlich. Dann fiel mir auf, dass nur dort das Licht durchkommt.',
  goal: [{ part: 'glocke', state: 'done' }, { part: 'roboter', state: 'done' }],
  fixed: [
    { id: 'bahn1', part: 'rampe', x: -1.05, y: 0.3, z: -0.35, yaw: 270, params: { groesse: 'gross' } },
    { id: 'kugel', part: 'stahlkugel', x: -1.05, y: 0.55, z: -0.55, yaw: 0 },
    { id: 'bahn2', part: 'kurve', x: -1.05, y: 0.25, z: 0.05, yaw: 270, params: { richtung: 'links' } },
    { id: 'bahn3', part: 'rampe', x: -0.65, y: 0, z: 0.05, yaw: 0, params: { groesse: 'gross' } },
    { id: 'platte', part: 'druckplatte', x: 0.4, y: 0, z: 0.05, yaw: 0, params: { channel: 'rot', gewicht: 1 } },
    { id: 'reihe', part: 'dominoreihe', x: 0.65, y: 0, z: 0.05, yaw: 0 },
    { id: 'glocke', part: 'glocke', x: 0.85, y: 0, z: 0.05, yaw: 0 },
    // The parade
    { id: 'band1', part: 'foerderband', x: -0.5, y: 0, z: -0.3, yaw: 0, params: { channel: 'blau', dauer: true } },
    { id: 'band2', part: 'foerderband', x: 0, y: 0, z: -0.3, yaw: 0, params: { channel: 'blau', dauer: true } },
    { id: 'band3', part: 'foerderband', x: 0.5, y: 0, z: -0.3, yaw: 0, params: { channel: 'blau', dauer: true } },
    { id: 'parade1', part: 'dominoreihe', x: 0.6, y: 0.1, z: -0.3, yaw: 0 },
    { id: 'parade2', part: 'dominoreihe', x: 0.3, y: 0.1, z: -0.3, yaw: 0 },
    { id: 'parade3', part: 'dominoreihe', x: -0.2, y: 0.1, z: -0.3, yaw: 0 },
    { id: 'parade4', part: 'dominoreihe', x: -0.5, y: 0.1, z: -0.3, yaw: 0 },
    { id: 'laserpodest', part: 'podest', x: 0.6, y: 0, z: 0.5, yaw: 0, params: { hoehe: 0.1 } },
    { id: 'laser', part: 'laser', x: 0.6, y: 0.1, z: 0.5, yaw: 90, params: { channel: 'rot', dauer: false } },
    { id: 'zellenklotz', part: 'klotz', x: 0.6, y: 0, z: -0.5, yaw: 0 },
    { id: 'zelle', part: 'fotozelle', x: 0.6, y: 0.1, z: -0.5, yaw: 90, params: { channel: 'gelb', bei: 'licht' } },
    // Way to the robot
    { id: 'turm1', part: 'podest', x: 1.05, y: 0, z: 0, yaw: 90, params: { hoehe: 0.4 } },
    { id: 'turm2', part: 'podest', x: 1.05, y: 0.4, z: 0, yaw: 90, params: { hoehe: 0.1 } },
    { id: 'toaster', part: 'toaster', x: 1.05, y: 0.5, z: 0, yaw: 90, params: { channel: 'gelb', wurf: 'vorn' } },
    { id: 'murmel', part: 'murmel', x: 1.05, y: 0.7, z: 0, yaw: 0 },
    { id: 'oben1', part: 'foerderband', x: 0.7, y: 0.25, z: -0.45, yaw: 180, params: { channel: 'blau', dauer: true } },
    { id: 'oben2', part: 'foerderband', x: 0.2, y: 0.25, z: -0.45, yaw: 180, params: { channel: 'blau', dauer: true } },
    { id: 'oben3', part: 'rampe', x: -0.3, y: 0.1, z: -0.45, yaw: 180, params: { groesse: 'gross' } },
    { id: 'roboter', part: 'roboter', x: -0.85, y: 0, z: -0.45, yaw: 0, params: { channel: 'gruen' } },
  ],
  inventory: [{ part: 'bande', count: 4 }, { part: 'trichter', count: 1 }, { part: 'rohr', count: 1 }],
  solution: [
    { part: 'bande', x: -0.15, y: 0, z: 0.05, yaw: 45 },
    { part: 'bande', x: -0.2, y: 0, z: 0.5, yaw: 225 },
    { part: 'bande', x: 0.2, y: 0, z: 0.45, yaw: 135 },
    { part: 'bande', x: 0.15, y: 0, z: 0, yaw: 315 },
    { part: 'rohr', x: 1.05, y: 0.35, z: -0.45, yaw: 180 },
    { part: 'trichter', x: 1.05, y: 0.6, z: -0.45, yaw: 0 },
  ],
  hints: [
    'Lass die Kugel einmal laufen und achte auf die Lücke in der Parade. Wer ist zuerst da?',
    'Wer zu früh kommt, nimmt einen Umweg. Je weiter er nach vorn führt, desto später erreicht die Kugel die Druckplatte.',
    'Vier Banden bilden drei Seiten eines Rechtecks: hinter der Rampe nach vorn, an der Tischkante nach rechts, vor der Druckplatte zurück und auf der alten Linie weiter. Hinter den gestapelten Podesten fängt der Trichter, was der Toaster wirft; der Rohrbogen darunter steht auf 35 cm und gibt die Murmel ans obere Band weiter.',
  ],
  parParts: 6,
  camera: { target: [0.05, 0.25, 0], azimuth: 10, polar: 58, distance: 2.7 },
  timeout: 14,
};
