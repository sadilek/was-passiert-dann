import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: laser and both turning mirrors hang on the same red cable. The switch that makes the light also turns the mirrors, so a
 * path that looks right before the start is wrong a moment later. Both have to stand one quarter turn early.
 */
export const level52: LevelDef = {
  n: 52, world: 'labor', title: 'Schlafaugen',
  goalText: 'Weck den Blechroboter.',
  story: 'Um sieben klingelt der Wecker, das Licht geht an, und zwei Spiegel schlagen die Augen auf. Vorher haben beide zur Wand geschaut. Bei mir dauert das länger.',
  goal: [{ part: 'roboter', state: 'done' }],
  fixed: [
    { id: 'startrampe', part: 'rampe', x: -1.05, y: 0, z: -0.45, yaw: 0, params: { groesse: 'klein' } },
    { id: 'startkugel', part: 'stahlkugel', x: -1.15, y: 0.1, z: -0.45, yaw: 0 },
    { id: 'steine1', part: 'dominoreihe', x: -0.7, y: 0, z: -0.45, yaw: 0 },
    { id: 'wecker', part: 'wecker', x: -0.45, y: 0, z: -0.45, yaw: 0, params: { sekunden: 2, ausgang: 'rot' } },
    { id: 'laser', part: 'laser', x: -1.0, y: 0, z: 0.35, yaw: 0, params: { channel: 'rot', dauer: false } },
    { id: 'zelle', part: 'fotozelle', x: 0.55, y: 0, z: -0.05, yaw: 0, params: { channel: 'gelb', bei: 'licht' } },
    // The magnet lets go as soon as the cell sees light
    { id: 'magnet', part: 'magnet', x: 0.95, y: 0, z: -0.4, yaw: 0, params: { channel: 'gelb', ruhe: 'an' } },
    { id: 'kugel', part: 'stahlkugel', x: 0.95, y: 0.35, z: -0.4, yaw: 0 },
    { id: 'rohr', part: 'rohr', x: 0.95, y: 0, z: -0.4, yaw: 270 },
    { id: 'steine2', part: 'dominoreihe', x: 0.95, y: 0, z: 0, yaw: 270 },
    { id: 'steine3', part: 'dominoreihe', x: 0.95, y: 0, z: 0.3, yaw: 270 },
    { id: 'roboter', part: 'roboter', x: 0.95, y: 0, z: 0.5, yaw: 0, params: { channel: 'blau' } },
  ],
  inventory: [{ part: 'drehspiegel', count: 2, params: { channel: 'rot' } }],
  solution: [
    { part: 'drehspiegel', x: 0, y: 0, z: 0.35, yaw: 45, params: { channel: 'rot' } },
    { part: 'drehspiegel', x: 0, y: 0, z: -0.05, yaw: 225, params: { channel: 'rot' } },
  ],
  hints: [
    'Der Wecker schaltet den roten Strom ein. Daran hängt der Laser, aber die Drehspiegel hängen auch daran. Was machen sie, wenn es klingelt?',
    'Jeder Drehspiegel macht beim Klingeln eine Vierteldrehung, gegen den Uhrzeigersinn. Stell beide so auf, dass sie erst danach richtig stehen.',
    'Der eine Drehspiegel steht vorn in der Bahn des Lasers und zeigt ihm vor dem Start den Rücken. Der andere steht genau dahinter, auf einer Linie mit der Fotozelle, und schaut vor dem Start von ihr weg.',
  ],
  parParts: 2,
  camera: { target: [0, 0.1, 0], azimuth: 10, polar: 48, distance: 2.5 },
  timeout: 12,
};
