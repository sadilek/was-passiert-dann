import type { LevelDef } from '../sim/types.ts';

/**
 * The big machine: loop, giant dominoes, catapult, funnel, laser, balloon, magnet, toy car, match, rocket. Four gaps, each a
 * known idea in a new place: height for the loop (a ramp), light around the corner (two mirrors), the ceiling for the balloon
 * (the same kind of ramp, used from below) and the last bit of fuse. The match burns only when everything before has worked.
 */
export const level20: LevelDef = {
  n: 20, world: 'sternwarte', title: 'Start frei!',
  goalText: 'Zünde die Rakete.',
  story: 'Zwanzig Maschinen, und bei jeder habe ich das letzte Stück weggelassen. An der Zeit lag es nicht. Ich wollte, dass jemand weiterbaut.',
  goal: [{ part: 'rakete', state: 'done' }],
  fixed: [
    // Back lane: start, gap 1, loop, giants
    { id: 'startkugel', part: 'stahlkugel', x: 1.1, y: 0.5, z: -0.5, yaw: 0 },
    { id: 'startrampe', part: 'rampe', x: 0.9, y: 0.25, z: -0.5, yaw: 180, params: { groesse: 'gross' } },
    { id: 'looping', part: 'looping', x: -0.05, y: 0, z: -0.5, yaw: 180 },
    { id: 'riese1', part: 'dominoriese', x: -0.4, y: 0, z: -0.6, yaw: 180 },
    { id: 'riese2', part: 'dominoriese', x: -0.6, y: 0, z: -0.6, yaw: 180 },
    { id: 'kurve1', part: 'dominokurve', x: -0.95, y: 0, z: -0.6, yaw: 180, params: { richtung: 'links' } },
    { id: 'kurve2', part: 'dominokurve', x: -0.95, y: 0, z: -0.3, yaw: 270, params: { richtung: 'links' } },
    { id: 'katapult', part: 'katapult', x: -0.5, y: 0, z: -0.3, yaw: 0, params: { spannung: 'stark' } },
    { id: 'wurfkugel', part: 'stahlkugel', x: -0.65, y: 0.05, z: -0.3, yaw: 0 },
    { id: 'trichter', part: 'trichter', x: 0.1, y: 0.25, z: -0.3, yaw: 0 },
    { id: 'rohr', part: 'rohr', x: 0.1, y: 0, z: -0.3, yaw: 270 },
    { id: 'schalter1', part: 'schalter', x: 0.1, y: 0, z: 0, yaw: 270, params: { channel: 'rot' } },
    // Light: gap 2 between laser and balloon string
    { id: 'laser', part: 'laser', x: -1.05, y: 0, z: 0.55, yaw: 0, params: { channel: 'rot', dauer: false } },
    { id: 'klotz', part: 'klotz', x: 0.2, y: 0, z: 0.55, yaw: 0 },
    { id: 'ballon', part: 'ballon', x: 0.4, y: 0, z: 0.2, yaw: 0, params: { faden: 0.2 } },
    // Tower: gap 3 is the ceiling between balloon and roof ramp
    { id: 'turm1', part: 'podest', x: 1.1, y: 0, z: 0.2, yaw: 0, params: { hoehe: 0.4 } },
    { id: 'turm2', part: 'podest', x: 1.1, y: 0.4, z: 0.2, yaw: 0, params: { hoehe: 0.3 } },
    { id: 'schalter2', part: 'schalter', x: 1.0, y: 0.7, z: 0.2, yaw: 0, params: { channel: 'gelb' } },
    { id: 'dachrampe', part: 'rampe', x: 0.8, y: 0.85, z: 0.2, yaw: 180, params: { groesse: 'gross' } },
    // Front lane: magnet, car, match; gap 4 is the fuse
    { id: 'magnet', part: 'magnet', x: 1.05, y: 0, z: 0.4, yaw: 180, params: { channel: 'gelb', ruhe: 'an' } },
    { id: 'magnetkugel', part: 'stahlkugel', x: 1.05, y: 0.35, z: 0.4, yaw: 0 },
    { id: 'rohr2', part: 'rohr', x: 1.05, y: 0, z: 0.4, yaw: 180 },
    { id: 'auto', part: 'aufziehauto', x: 0.8, y: 0, z: 0.4, yaw: 180 },
    { id: 'streichholz', part: 'streichholz', x: 0.25, y: 0, z: 0.4, yaw: 180 },
    { id: 'rakete', part: 'rakete', x: -0.6, y: 0, z: 0.1, yaw: 90 },
  ],
  inventory: [
    { part: 'rampe', count: 2, params: { groesse: 'gross' } }, { part: 'spiegel', count: 2 },
    { part: 'zuendschnur', count: 2 }, { part: 'zuendschnurkurve', count: 1 },
  ],
  solution: [
    { part: 'rampe', x: 0.4, y: 0, z: -0.5, yaw: 180, params: { groesse: 'gross' } },
    { part: 'spiegel', x: -0.1, y: 0, z: 0.55, yaw: 135 },
    { part: 'spiegel', x: -0.1, y: 0, z: 0.2, yaw: 315 },
    { part: 'rampe', x: 0.3, y: 0.6, z: 0.2, yaw: 180, params: { groesse: 'gross' } },
    { part: 'zuendschnur', x: 0, y: 0, z: 0.4, yaw: 180 },
    { part: 'zuendschnur', x: -0.3, y: 0, z: 0.4, yaw: 180 },
    { part: 'zuendschnurkurve', x: -0.6, y: 0, z: 0.4, yaw: 180, params: { richtung: 'rechts' } },
  ],
  hints: [
    'Geh die Maschine ab: Looping, Katapult, Laser, Ballon, Auto, Streichholz, Rakete. An vier Stellen hört der Weg auf, und jede davon kennst du.',
    'Zwei gleiche Rampen, zwei Aufgaben: Auf der einen rollt eine Kugel, unter der anderen gleitet ein Ballon. Die Spiegel bringen das Licht zum Faden.',
    'Eine Rampe schließt hinten die Lücke vor dem Looping. Die andere hängt auf 60 cm über dem Ballon, das hohe Ende nach rechts. Ein Spiegel vorn links vom Klotz, der zweite dahinter auf der Linie des Ballons. Zwei Schnüre und die Kurve laufen vom Streichholz zur Rakete.',
  ],
  parParts: 7,
  camera: { target: [0, 0.3, 0], azimuth: -16, polar: 59, distance: 2.7 },
  timeout: 26,
};
