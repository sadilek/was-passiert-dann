import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: the light does its first job and then sends itself on. Behind the ice it finds the photocell, and that turns the mirror. The
 * mirror only turns one way, so there is one right side to begin with. Trap: the other ice first, then the next
 * quarter turn shows the light a blind back.
 */
export const level56: LevelDef = {
  n: 56, world: 'labor', title: 'Weitergereicht',
  goalText: 'Weck den Blechroboter und bring die Glocke zum Läuten.',
  story: 'In der Bäckerei gibt es zwei Schlangen und nur einen Bäcker. Ist die eine bedient, dreht er sich zur anderen um. Er dreht sich immer linksherum.',
  goal: [{ part: 'roboter', state: 'done' }, { part: 'glocke', state: 'done' }],
  fixed: [
    { id: 'laser', part: 'laser', x: -1.1, y: 0, z: 0, yaw: 0, params: { channel: 'rot', dauer: true } },
    { id: 'eis1', part: 'eisblock', x: 0.1, y: 0, z: -0.3, yaw: 0 },
    { id: 'rampe1', part: 'rampe', x: -0.1, y: 0, z: -0.3, yaw: 0, params: { groesse: 'klein' } },
    { id: 'kugel1', part: 'stahlkugel', x: -0.2, y: 0.1, z: -0.3, yaw: 0 },
    { id: 'roboter', part: 'roboter', x: 0.6, y: 0, z: -0.3, yaw: 0, params: { channel: 'gelb' } },
    { id: 'eis2', part: 'eisblock', x: 0.1, y: 0, z: 0.3, yaw: 0 },
    { id: 'rampe2', part: 'rampe', x: 0.3, y: 0, z: 0.3, yaw: 180, params: { groesse: 'klein' } },
    { id: 'kugel2', part: 'stahlkugel', x: 0.4, y: 0.1, z: 0.3, yaw: 0 },
    { id: 'glocke', part: 'glocke', x: -0.35, y: 0, z: 0.3, yaw: 0 },
  ],
  inventory: [{ part: 'drehspiegel', count: 1, params: { channel: 'blau' } }, { part: 'fotozelle', count: 1, params: { channel: 'blau', bei: 'licht' } }],
  solution: [
    { part: 'drehspiegel', x: 0.1, y: 0, z: 0, yaw: 135, params: { channel: 'blau' } },
    { part: 'fotozelle', x: 0.1, y: 0, z: -0.5, yaw: 90, params: { channel: 'blau', bei: 'licht' } },
  ],
  hints: [
    'Zwei Eisblöcke, aber nur ein Laser. Wer sagt dem Drehspiegel, dass das erste Eis fertig ist?',
    'Hinter dem Eis ist es dunkel, bis es geschmolzen ist. Genau dort merkt eine Fotozelle, dass die Arbeit getan ist. Der Drehspiegel dreht sich nur linksherum, also zählt, mit welchem Eis er anfängt.',
    'Der Drehspiegel steht in der Bahn des Lasers, genau zwischen den beiden Eisblöcken, und leuchtet vor dem Start auf das hintere Eis. Die Fotozelle steht hinter diesem Eis und schaut nach vorn zum Spiegel.',
  ],
  parParts: 2,
  camera: { target: [0, 0.1, 0], azimuth: 0, polar: 47, distance: 2.6 },
  timeout: 16,
};
