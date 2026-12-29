import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: a queue moves up only downhill. With the lift right at the foot of the slope all three marbles get in, and a belt
 * on top makes up for the way that is missing now.
 * Trap: the lift next to the tower needs no belt at all, but on the flat lane the third marble stops short of the door.
 */
export const level72: LevelDef = {
  n: 72, world: 'werkstatt', title: 'Hinten anstellen',
  goalText: 'Bring alle drei Murmeln in den Korb.',
  story: 'Vor dem Aufzug steht die Schlange bis auf die Treppe. Auf der Treppe rückt jeder von allein nach. Auf dem flachen Boden bleibt der Letzte stehen und träumt.',
  goal: [{ part: 'korb', state: 'done' }],
  fixed: [
    { id: 'hang1', part: 'schiene', x: 1, y: 0.05, z: -0.1, yaw: 180 },
    { id: 'hang2', part: 'schiene', x: 0.7, y: 0, z: -0.1, yaw: 180 },
    { id: 'm1', part: 'murmel', x: 0.9, y: 0.1, z: -0.1, yaw: 0 },
    { id: 'm2', part: 'murmel', x: 1, y: 0.1, z: -0.1, yaw: 0 },
    { id: 'm3', part: 'murmel', x: 1.1, y: 0.1, z: -0.1, yaw: 0 },
    { id: 'podest1', part: 'podest', x: -0.25, y: 0, z: -0.1, yaw: 0, params: { hoehe: 0.1 } },
    { id: 'korb', part: 'korb', x: -0.25, y: 0.1, z: -0.1, yaw: 0, params: { anzahl: 3 } },
  ],
  inventory: [{ part: 'paternoster', count: 1 }, { part: 'foerderband', count: 1, params: { dauer: true } }],
  solution: [
    { part: 'paternoster', x: 0.4, y: 0, z: -0.1, yaw: 180 },
    { part: 'foerderband', x: 0.05, y: 0.3, z: -0.1, yaw: 180, params: { dauer: true } },
  ],
  hints: [
    'Der Paternoster nimmt immer nur eine Murmel auf einmal mit. Die anderen müssen von allein nachrücken.',
    'Auf der schrägen Bahn rückt jede Murmel nach, auf dem flachen Tisch bleibt die letzte stehen. Oben fehlt dann noch ein Stück bis zum Korb.',
    'Stell den Paternoster direkt an das untere Ende der Bahn, mit der Tür zu den Murmeln. Das Förderband hängst du dicht unter seinen Ausgang, so dass es bis über den Korb reicht.',
  ],
  parParts: 2, timeout: 20,
  camera: { target: [0, 0.2, 0], azimuth: -12, polar: 46, distance: 2.6 },
};
