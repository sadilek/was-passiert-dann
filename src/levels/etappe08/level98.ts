import type { LevelDef } from '../../sim/types.ts';

/** In canon: one cuckoo sings while the other takes a breath, so the lamp never goes out and the flower dares to open. */
export const level98: LevelDef = {
  n: 98, world: 'kueche', title: 'Im Kanon',
  goalText: 'Bring die Blume zum Blühen.',
  story: 'Im Kirchenchor darf man die Pausen nicht hören. Also holen die einen Luft, solange die anderen singen. Der Dirigent hat noch nichts gemerkt.',
  goal: [{ part: 'blume', state: 'done' }],
  fixed: [
    { id: 'band', part: 'foerderband', x: 0, y: 0.05, z: -0.35, yaw: 270, params: { channel: 'gruen', dauer: true } },
    { id: 'erste', part: 'murmel', x: 0, y: 0.15, z: -0.2, yaw: 0 },
    { id: 'weiche', part: 'weiche', x: 0, y: 0.1, z: 0.05, yaw: 270, params: { start: 'links' } },
    { id: 'links', part: 'schiene', x: -0.3, y: 0.05, z: 0.05, yaw: 180 },
    { id: 'rechts', part: 'schiene', x: 0.3, y: 0.05, z: 0.05, yaw: 0 },
    { id: 'uhr1', part: 'kuckucksuhr', x: -0.6, y: 0, z: 0.05, yaw: 270, params: { channel: 'rot', sekunden: 3 } },
    { id: 'ohr', part: 'hoerrohr', x: 0, y: 0, z: 0.3, yaw: 270, params: { channel: 'gelb', weite: 1 } },
    { id: 'lampe', part: 'lampe', x: 0.25, y: 0, z: 0.45, yaw: 0, params: { channel: 'gelb' } },
    { id: 'blume', part: 'blume', x: 0, y: 0, z: 0.5, yaw: 0, params: { licht: true } },
    { id: 'kanne', part: 'giesskanne', x: -0.25, y: 0, z: 0.5, yaw: 0 },
    { id: 'rampe', part: 'rampe', x: -0.75, y: 0, z: 0.5, yaw: 0, params: { groesse: 'klein' } },
    { id: 'regen', part: 'murmel', x: -0.85, y: 0.1, z: 0.5, yaw: 0 },
  ],
  inventory: [{ part: 'kuckucksuhr', count: 1, params: { channel: 'blau', sekunden: 3 } }, { part: 'murmel', count: 1 }],
  solution: [{ part: 'kuckucksuhr', x: 0.6, y: 0, z: 0.05, yaw: 270, params: { channel: 'blau', sekunden: 3 } }, { part: 'murmel', x: 0, y: 0.15, z: -0.35, yaw: 0 }],
  hints: [
    'Die Blume braucht Wasser und Licht. Die Lampe geht nur an, solange das Hörrohr etwas hört, und zwischen zwei Rufen ist es still.',
    'In jeder Pause geht die Blüte wieder zu. Ein zweiter Kuckuck könnte genau dann rufen, wenn der erste Luft holt.',
    'Die zweite Uhr steht hinter der Schiene auf der anderen Seite, genau wie die erste. Die zweite Murmel liegt in der Mitte des Förderbands, eine Handbreit hinter der ersten, und kommt dadurch ein wenig später an.',
  ],
  parParts: 2,
  camera: { target: [0, 0.1, 0.05], azimuth: 0, polar: 52, distance: 2.5 },
  timeout: 14,
};
