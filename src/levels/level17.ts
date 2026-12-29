import type { LevelDef } from '../sim/types.ts';

/**
 * Idea: for the balloon the world is upside down. It "rolls" up along the underside of a slanted ramp, towards the high end.
 * The fixed ramp above the switch shows how it is meant. The cactus punishes a first ramp that hangs too low, and the fixed
 * ramp only catches what arrives below its low end, so the second one must not hang too high.
 */
export const level17: LevelDef = {
  n: 17, world: 'sternwarte', title: 'Steigflug',
  goalText: 'Bring die Lampe zum Leuchten.',
  story: 'Es ist alles eine Frage der Blickrichtung. Für den Ballon ist die Decke der Boden. Ich beneide ihn ein wenig.',
  goal: [{ part: 'lampe', state: 'done' }],
  fixed: [
    { id: 'startrampe', part: 'rampe', x: -1.0, y: 0, z: 0.45, yaw: 0, params: { groesse: 'klein' } },
    { id: 'startkugel', part: 'stahlkugel', x: -1.1, y: 0.1, z: 0.45, yaw: 0 },
    { id: 'ballon', part: 'ballon', x: -0.7, y: 0, z: 0, yaw: 0, params: { faden: 0.2 } },
    { id: 'sockel', part: 'podest', x: -0.3, y: 0, z: 0, yaw: 90, params: { hoehe: 0.3 } },
    { id: 'kaktus', part: 'kaktus', x: -0.3, y: 0.3, z: 0, yaw: 0 },
    // Tower under the dome, narrow side to the front so that the gap behind the belt can be seen past it
    { id: 'turm1', part: 'podest', x: 0.6, y: 0, z: 0, yaw: 90, params: { hoehe: 0.4 } },
    { id: 'turm2', part: 'podest', x: 0.6, y: 0.4, z: 0, yaw: 90, params: { hoehe: 0.4 } },
    { id: 'turm3', part: 'podest', x: 0.6, y: 0.8, z: 0, yaw: 90, params: { hoehe: 0.1 } },
    { id: 'schalter1', part: 'schalter', x: 0.55, y: 0.9, z: 0, yaw: 0, params: { channel: 'gelb' } },
    { id: 'dachrampe', part: 'rampe', x: 0.35, y: 1.05, z: 0, yaw: 180, params: { groesse: 'gross' } },
    // Way down: belt, rails along the back edge, loop
    { id: 'band', part: 'foerderband', x: 1.05, y: 0.85, z: 0.25, yaw: 90, params: { channel: 'gelb', dauer: false } },
    { id: 'murmel', part: 'murmel', x: 1.05, y: 0.95, z: 0.4, yaw: 0 },
    { id: 'bahn1', part: 'kurve', x: 1.05, y: 0.85, z: -0.45, yaw: 90, params: { richtung: 'links' } },
    { id: 'bahn2', part: 'rampe', x: 0.65, y: 0.6, z: -0.45, yaw: 180, params: { groesse: 'gross' } },
    { id: 'looping', part: 'looping', x: -0.3, y: 0.35, z: -0.45, yaw: 180 },
    { id: 'podest1', part: 'podest', x: -0.7, y: 0, z: -0.55, yaw: 0, params: { hoehe: 0.3 } },
    { id: 'podest2', part: 'podest', x: -1.0, y: 0, z: -0.55, yaw: 0, params: { hoehe: 0.3 } },
    { id: 'podest3', part: 'podest', x: -1.05, y: 0, z: -0.3, yaw: 90, params: { hoehe: 0.3 } },
    { id: 'podest4', part: 'podest', x: -1.05, y: 0, z: 0, yaw: 90, params: { hoehe: 0.3 } },
    { id: 'reihe1', part: 'dominoreihe', x: -0.8, y: 0.3, z: -0.55, yaw: 180 },
    { id: 'reihekurve', part: 'dominokurve', x: -1.1, y: 0.3, z: -0.55, yaw: 180, params: { richtung: 'links' } },
    { id: 'reihe2', part: 'dominoreihe', x: -1.1, y: 0.3, z: -0.25, yaw: 270 },
    { id: 'schalter2', part: 'schalter', x: -1.1, y: 0.3, z: -0.05, yaw: 270, params: { channel: 'blau' } },
    { id: 'lampe', part: 'lampe', x: -1.05, y: 0, z: 0.25, yaw: 0, params: { channel: 'blau' } },
  ],
  inventory: [
    { part: 'rampe', count: 3, params: { groesse: 'gross' } }, { part: 'schere', count: 1 }, { part: 'bande', count: 1 },
    { part: 'schiene', count: 1 },
  ],
  solution: [
    { part: 'bande', x: -0.65, y: 0, z: 0.45, yaw: 135 },
    { part: 'schere', x: -0.7, y: 0, z: 0.15, yaw: 90 },
    { part: 'rampe', x: -0.65, y: 0.55, z: 0, yaw: 180, params: { groesse: 'gross' } },
    { part: 'rampe', x: -0.15, y: 0.8, z: 0, yaw: 180, params: { groesse: 'gross' } },
    { part: 'schiene', x: 1.05, y: 0.9, z: -0.15, yaw: 90 },
    { part: 'rampe', x: 0.15, y: 0.35, z: -0.45, yaw: 180, params: { groesse: 'gross' } },
  ],
  hints: [
    'Stell dir die Maschine auf den Kopf gestellt vor. Dann ist der Ballon eine Kugel, und eine Rampe bleibt eine Rampe.',
    'Unter einer schrägen Rampe gleitet der Ballon zu ihrem hohen Ende. Er muss über den Kaktus hinweg und trotzdem noch unter die feste Rampe am Schalter.',
    'Zwei große Rampen verlängern die feste Rampe am Schalter nach links, bis über den Ballon: die obere auf 80 cm, die untere auf 55 cm. Die dritte und die Schiene gehören in die Bahn an der Rückseite. Bande und Schere holen den Ballon vom Faden.',
  ],
  parParts: 6,
  camera: { target: [0.05, 0.53, 0], azimuth: -16, polar: 54, distance: 3.0 },
  timeout: 20,
};
