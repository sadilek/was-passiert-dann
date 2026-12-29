import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: a hand in front of the lamp. Fan and belt run as long as the light barrier sees a shadow. The boxing glove punches thin
 * air, but it stays extended: if the hand cannot come to the light, the light has to come to the hand. Any pair of mirrors
 * in line brings the light to the photocell, only one column leads past the fist. The steel ball rolls under the beam.
 */
export const level55: LevelDef = {
  n: 55, world: 'labor', title: 'Schattentheater',
  goalText: 'Weck den Blechroboter.',
  story: 'Heute Abend gab es Schattentheater. Eine Hand vor der Lampe, und auf einmal war da ein Hund. Der Künstler hat die Hand dann einfach nicht mehr weggenommen.',
  goal: [{ part: 'roboter', state: 'done' }],
  fixed: [
    // Right behind the glove: with room for a mirror in between, the ball would bounce off it and roll all the way to the robot
    { id: 'startrampe', part: 'rampe', x: -0.6, y: 0, z: 0.2, yaw: 0, params: { groesse: 'klein' } },
    { id: 'startkugel', part: 'stahlkugel', x: -0.7, y: 0.1, z: 0.2, yaw: 0 },
    { id: 'handschuh', part: 'boxhandschuh', x: -0.3, y: 0, z: 0.2, yaw: 0 },
    { id: 'laser', part: 'laser', x: -1.1, y: 0, z: 0.55, yaw: 0, params: { channel: 'rot', dauer: true } },
    { id: 'zelle', part: 'fotozelle', x: 0.65, y: 0, z: -0.1, yaw: 0, params: { channel: 'gelb', bei: 'schatten' } },
    // Everything on the yellow cable needs the shadow for as long as the ball travels
    { id: 'ventilator', part: 'ventilator', x: -0.6, y: 0, z: -0.4, yaw: 0, params: { channel: 'gelb' } },
    { id: 'ball', part: 'gummiball', x: -0.35, y: 0, z: -0.4, yaw: 0 },
    { id: 'rampe', part: 'rampe', x: -0.05, y: 0, z: -0.4, yaw: 180, params: { groesse: 'klein' } },
    { id: 'band', part: 'foerderband', x: 0.35, y: 0, z: -0.4, yaw: 0, params: { channel: 'gelb', dauer: false } },
    { id: 'steine1', part: 'dominokurve', x: 1.0, y: 0, z: -0.4, yaw: 0, params: { richtung: 'rechts' } },
    { id: 'steine2', part: 'dominoreihe', x: 1.0, y: 0, z: -0.1, yaw: 270 },
    { id: 'steine3', part: 'dominoreihe', x: 1.0, y: 0, z: 0.2, yaw: 270 },
    { id: 'roboter', part: 'roboter', x: 1.0, y: 0, z: 0.4, yaw: 0, params: { channel: 'blau' } },
  ],
  inventory: [{ part: 'spiegel', count: 2 }],
  solution: [
    { part: 'spiegel', x: 0.1, y: 0, z: 0.55, yaw: 135 },
    { part: 'spiegel', x: 0.1, y: 0, z: -0.1, yaw: 315 },
  ],
  hints: [
    'Ventilator und Förderband laufen nur, solange die Fotozelle Schatten sieht. Dafür muss sie erst einmal Licht haben. Und dann eine Hand davor.',
    'Der Boxhandschuh trifft niemanden, aber er bleibt ausgestreckt stehen. Die Hand kommt nicht zum Licht, also muss das Licht zur Hand kommen.',
    'Beide Spiegel stehen auf dem Tisch, genau hintereinander. Der vordere holt den Strahl vom Tischrand, der hintere schickt ihn zur Fotozelle. Dazwischen muss der Strahl dort vorbei, wo die Faust stehen bleibt.',
  ],
  parParts: 2,
  camera: { target: [0, 0.1, 0], azimuth: 4, polar: 50, distance: 2.5 },
  timeout: 12,
};
