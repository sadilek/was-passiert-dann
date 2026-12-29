import type { LevelDef } from '../../sim/types.ts';

/**
 * Rapids: two belts run against the marble. Speed does not help, whatever rolls onto them is braked and carried back. Only something
 * with a motor gets across, so the car has to push. The pipe at the far bank lets the marble in, but no car.
 * Trap: closing the gap in the track and hoping that the steel ball pushes hard enough.
 * No loose balls in the inventory: one laid on the last rail would do without the river.
 */
export const level64: LevelDef = {
  n: 64, world: 'sternwarte', title: 'Stromschnellen',
  goalText: 'Bring die Glühlampe zum Leuchten.',
  story: 'Auf der Donau kam mir ein Ruderer entgegen, eine Stunde lang. Gerudert hat er sehr schön, nur vorwärts kam er nicht. Das Motorboot neben ihm hatte es leichter.',
  goal: [{ part: 'lampe', state: 'done' }],
  fixed: [
    { id: 'startband', part: 'foerderband', x: -1.05, y: 0.35, z: 0.25, yaw: 90, params: { channel: 'gruen', dauer: true } },
    { id: 'startkugel', part: 'stahlkugel', x: -1.05, y: 0.45, z: 0.4, yaw: 0 },
    { id: 'startkurve', part: 'kurve', x: -1.05, y: 0.4, z: -0.15, yaw: 90, params: { richtung: 'rechts' } },
    { id: 'ufer', part: 'podest', x: -0.75, y: 0, z: -0.15, yaw: 0, params: { hoehe: 0.4 } },
    { id: 'murmel', part: 'murmel', x: -0.6, y: 0.4, z: -0.15, yaw: 0 },
    { id: 'strom1', part: 'foerderband', x: -0.35, y: 0.3, z: -0.15, yaw: 180, params: { channel: 'gruen', dauer: true } },
    { id: 'strom2', part: 'foerderband', x: 0.15, y: 0.3, z: -0.15, yaw: 180, params: { channel: 'gruen', dauer: true } },
    { id: 'rohr', part: 'rohr', x: 0.45, y: 0.2, z: -0.15, yaw: 0 },
    // Gap: the bend
    { id: 'bahn', part: 'schiene', x: 0.7, y: 0.1, z: 0.15, yaw: 270 },
    { id: 'sockel', part: 'podest', x: 0.7, y: 0, z: 0.45, yaw: 90, params: { hoehe: 0.1 } },
    { id: 'schalter', part: 'schalter', x: 0.7, y: 0.1, z: 0.4, yaw: 270, params: { channel: 'gelb' } },
    { id: 'lampe', part: 'lampe', x: 1.0, y: 0, z: 0.2, yaw: 0, params: { channel: 'gelb' } },
  ],
  inventory: [{ part: 'aufziehauto', count: 1 }, { part: 'kurve', count: 1, params: { richtung: 'rechts' } }],
  solution: [
    { part: 'aufziehauto', x: -0.75, y: 0.4, z: -0.15, yaw: 0 },
    { part: 'kurve', x: 0.7, y: 0.15, z: -0.15, yaw: 0, params: { richtung: 'rechts' } },
  ],
  hints: [
    'Die Förderbänder laufen der Glasmurmel entgegen. Mehr Schwung hilft nicht, sie wird jedes Mal zurückgetragen. Was fährt aus eigener Kraft?',
    'Das Aufziehauto kommt gegen den Strom an, wenn ihm die Stahlkugel von hinten einen Stoß gibt. Ins Rohr passt es nicht, aber es kann etwas hineinschieben. Und hinter dem Rohr fehlt ein Stück Bahn.',
    'Stell das Aufziehauto links auf das Podest, gleich hinter die Glasmurmel, die Nase zu den Förderbändern. Die Kurve kommt an das Ende vom Rohr und führt nach vorn zur Schiene.',
  ],
  parParts: 2,
  camera: { target: [-0.05, 0.2, 0], azimuth: -14, polar: 52, distance: 2.55 },
  timeout: 16,
};
