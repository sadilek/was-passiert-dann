import type { LevelDef } from '../../sim/types.ts';

/**
 * Introduces the turning mirror. The first run already shows it: one ball knocks, the mirror opens and throws the light to the
 * back of the table, where nobody is. One more knock would turn it to the photocell, and a second ball is rolling past.
 */
export const level51: LevelDef = {
  n: 51, world: 'labor', title: 'Anklopfen',
  goalText: 'Bring die Glühlampe zum Leuchten.',
  story: 'Mein Nachbar klopft einmal, und der Spiegel leuchtet zum Fenster hinaus. Zum Lesen brauche ich das Licht aber am Bett. Ich habe zurückgeklopft.',
  goal: [{ part: 'lampe', state: 'done' }],
  fixed: [
    { id: 'laser', part: 'laser', x: -0.9, y: 0, z: 0, yaw: 0, params: { channel: 'rot', dauer: true } },
    { id: 'drehspiegel', part: 'drehspiegel', x: 0.3, y: 0, z: 0, yaw: 45, params: { channel: 'blau' } },
    { id: 'zelle', part: 'fotozelle', x: 0.3, y: 0, z: 0.5, yaw: 270, params: { channel: 'gelb', bei: 'licht' } },
    { id: 'lampe', part: 'lampe', x: 0.75, y: 0, z: 0.25, yaw: 0, params: { channel: 'gelb' } },
    // The first knock comes from the right
    { id: 'rampe1', part: 'rampe', x: 1.0, y: 0, z: 0, yaw: 180, params: { groesse: 'klein' } },
    { id: 'kugel1', part: 'stahlkugel', x: 1.1, y: 0.1, z: 0, yaw: 0 },
    // The second ball takes its time, then it rolls along the back and off the table
    { id: 'band', part: 'foerderband', x: -0.95, y: 0, z: -0.4, yaw: 0, params: { channel: 'gruen', dauer: true } },
    { id: 'kugel2', part: 'stahlkugel', x: -1.15, y: 0.1, z: -0.4, yaw: 0 },
    { id: 'rampe2', part: 'rampe', x: -0.55, y: 0, z: -0.4, yaw: 0, params: { groesse: 'klein' } },
  ],
  inventory: [{ part: 'bande', count: 1 }],
  solution: [{ part: 'bande', x: 0.35, y: 0, z: -0.4, yaw: 45 }],
  hints: [
    'Einmal klopfen, eine Vierteldrehung. Nach der ersten Stahlkugel leuchtet der Drehspiegel nach hinten. Wie oft muss es noch klopfen?',
    'Die zweite Stahlkugel rollt hinten nur vorbei. Eine Bande kann sie zum Drehspiegel umlenken.',
    'Stell die Bande hinten auf den Tisch, mitten in die Bahn der zweiten Kugel und genau hinter den Drehspiegel. Schräg gestellt schickt sie die Kugel nach vorn, direkt gegen den Teller.',
  ],
  parParts: 1,
  camera: { target: [0, 0.1, 0], azimuth: 0, polar: 48, distance: 2.5 },
  timeout: 12,
};
