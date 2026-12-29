import type { LevelDef } from '../../sim/types.ts';

/** Three left turns make a right turn: the mirror only turns anticlockwise, and only the cuckoo knocks three times. */
export const level96: LevelDef = {
  n: 96, world: 'kueche', title: 'Dreimal links',
  goalText: 'Starte die Rakete.',
  story: 'Auf unserem Marktplatz darf man nur links abbiegen. Ich wollte nach rechts. Beim dritten Mal war ich da.',
  goal: [{ part: 'rakete', state: 'done' }],
  fixed: [
    { id: 'laser', part: 'laser', x: -0.8, y: 0, z: 0.05, yaw: 0, params: { channel: 'gelb', dauer: true } },
    { id: 'spiegel', part: 'drehspiegel', x: 0.2, y: 0, z: 0.05, yaw: 225, params: { channel: 'blau' } },
    { id: 'kerze', part: 'kerze', x: 0.2, y: 0, z: -0.3, yaw: 0, params: { an: false } },
    { id: 'rakete', part: 'rakete', x: 0.2, y: 0, z: -0.45, yaw: 90 },
    { id: 'rampe', part: 'rampe', x: -1.05, y: 0, z: 0.35, yaw: 90, params: { groesse: 'klein' } },
    { id: 'kugel', part: 'murmel', x: -1.05, y: 0.1, z: 0.45, yaw: 0 },
  ],
  inventory: [
    { part: 'kuckucksuhr', count: 1, params: { channel: 'rot', sekunden: 3 } }, { part: 'hoerrohr', count: 1, params: { channel: 'blau', weite: 0.3 } },
    { part: 'glocke', count: 1 }, { part: 'schalter', count: 1, params: { channel: 'blau' } },
  ],
  solution: [
    { part: 'kuckucksuhr', x: -1.05, y: 0, z: -0.25, yaw: 270, params: { channel: 'rot', sekunden: 3 } },
    { part: 'hoerrohr', x: -0.85, y: 0, z: -0.3, yaw: 0, params: { channel: 'blau', weite: 0.3 } },
  ],
  hints: [
    'Der Drehspiegel dreht sich bei jedem Anstoß ein Stück, immer in dieselbe Richtung. Die Kerze steht aber auf der anderen Seite.',
    'Ein Anstoß reicht nicht, zwei auch nicht. Wer meldet sich denn immer dreimal?',
    'Die Kuckucksuhr steht der Murmel im Weg, irgendwo hinter der Rampe. Das Hörrohr steht dicht daneben und schickt jeden Ruf an den Drehspiegel.',
  ],
  parParts: 2,
  camera: { target: [-0.1, 0.1, 0], azimuth: 0, polar: 50, distance: 2.6 },
  timeout: 16,
};
