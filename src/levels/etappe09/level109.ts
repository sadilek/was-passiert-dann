import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: a light that switches itself off keeps coming back. The turntable needs three knocks until its beam sweeps across the thread of the
 * hammer. Its own light would reach the photocell with one mirror, but turns away after the first knock; the light that the photocell itself
 * switches off knocks for ever.
 */
export const level109: LevelDef = {
  n: 109, world: 'labor', title: 'Leuchtfeuer',
  goalText: 'Läute die Glocke.',
  story: 'Der Leuchtturm macht sich selbst das Licht aus und wieder an, die ganze Nacht. Der Wärter sagt, sonst wäre es bloß eine Lampe.',
  goal: [{ part: 'glocke', state: 'done' }],
  fixed: [
    // The beam that has to be turned: it starts towards the front, on the third knock it sweeps across the thread of the hammer
    { id: 'laser2', part: 'laser', x: -0.95, y: 0, z: 0, yaw: 0, params: { channel: 'blau', dauer: true } },
    { id: 'drehspiegel', part: 'drehspiegel', x: 0, y: 0, z: 0, yaw: 225, params: { channel: 'blau' } },
    { id: 'zelle', part: 'fotozelle', x: 0.5, y: 0, z: 0.25, yaw: 0, params: { channel: 'blau', bei: 'licht' } },
    // The light that the photocell switches off
    { id: 'laser1', part: 'laser', x: 1.05, y: 0, z: 0.5, yaw: 180, params: { channel: 'rot', dauer: false } },
    { id: 'relais', part: 'relais', x: 0.8, y: 0, z: 0.25, yaw: 0, params: { a: 'blau', b: 'gelb', ausgang: 'rot', art: 'nicht' } },
    { id: 'hammer', part: 'pendelhammer', x: 0, y: 0, z: -0.4, yaw: 180 },
    // Fence in front of the thread: only the slanting beam of the third knock gets past its left end. It stops the straight ones and those that
    // a mirror throws back out of the sweep of the first knock
    { id: 'zaun', part: 'bande', x: 0.4, y: 0, z: -0.2, yaw: 90 },
    { id: 'steine1', part: 'dominoreihe', x: -0.25, y: 0, z: -0.4, yaw: 180 },
    { id: 'steine2', part: 'dominoreihe', x: -0.55, y: 0, z: -0.4, yaw: 180 },
    { id: 'glocke', part: 'glocke', x: -0.8, y: 0, z: -0.4, yaw: 0 },
  ],
  inventory: [{ part: 'spiegel', count: 2 }],
  solution: [
    { part: 'spiegel', x: -0.3, y: 0, z: 0.5, yaw: 45 },
    { part: 'spiegel', x: -0.3, y: 0, z: 0.25, yaw: 315 },
  ],
  hints: [
    'Der Drehspiegel dreht sich jedes Mal ein Stück, wenn das blaue Kabel neu Strom bekommt. Einmal reicht nicht. Wer könnte ihn immer wieder anstoßen?',
    'Sieht die Fotozelle Licht, macht das Relais den vorderen Laser aus. Dann sieht sie nichts mehr, und er geht wieder an. Dafür muss sie genau in sein Licht schauen.',
    'Stell den ersten Spiegel vorn links schräg in den vorderen Strahl, sodass er das Licht nach hinten schickt. Der zweite kommt dahinter, auf gleicher Höhe wie die Fotozelle, und lenkt es nach rechts genau in ihr Fenster.',
  ],
  parParts: 2,
  camera: { target: [0, 0.12, 0], azimuth: 6, polar: 42, distance: 2.45 },
  timeout: 14,
};
