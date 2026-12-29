import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: the fire calls its own fire brigade, but the brigade needs time. Water belongs where the flame will be, not where it is.
 * Trap: turning the dominoes towards the fuse at once; the water then lands on ashes, a hand's breadth behind the spark.
 */
export const level47: LevelDef = {
  n: 47, world: 'kueche', title: 'Die Feuerwehr',
  goalText: 'Weck den Roboter.',
  story: 'Die Feuerwehr nebenan ist schnell. Aber wenn man sie ruft, brennt es hier, und wenn sie kommt, brennt es dort. Der Hauptmann fragt jetzt immer, wohin das Feuer will.',
  goal: [{ part: 'roboter', state: 'done' }],
  fixed: [
    // One fuse along the back, past the first firecracker (the alarm) to the second one (the damage)
    { id: 'zuender', part: 'kerze', x: -1.05, y: 0, z: -0.25, yaw: 0, params: { an: true } },
    ...[-0.85, -0.55, -0.25].map((x, i) => ({ id: `schnur${i + 1}`, part: 'zuendschnur', x, y: 0, z: -0.25, yaw: 0 })),
    { id: 'alarm', part: 'knallfrosch', x: -0.75, y: 0, z: -0.15, yaw: 0 },
    // So far from the robot that the dominoes of the stock cannot carry its bang there
    { id: 'frosch', part: 'knallfrosch', x: -0.05, y: 0, z: -0.25, yaw: 0 },
    // The bang topples the dominoes, they run along the front
    { id: 'reihe', part: 'dominoreihe', x: -0.85, y: 0, z: 0.1, yaw: 270 },
    { id: 'kurve', part: 'dominokurve', x: -0.85, y: 0, z: 0.4, yaw: 270, params: { richtung: 'links' } },
    // The rubber ball lies in front of the fan until the alarm clock rings
    { id: 'ventilator', part: 'ventilator', x: -0.15, y: 0, z: -0.5, yaw: 0, params: { channel: 'rot' } },
    { id: 'ball', part: 'gummiball', x: 0.15, y: 0, z: -0.5, yaw: 0 },
    { id: 'roboter', part: 'roboter', x: 1.1, y: 0, z: -0.5, yaw: 0, params: { channel: 'gruen' } },
    // Dominoes behind the ball would hold it there without the can. No row fits between these two, but the ball does
    { id: 'kaktus1', part: 'kaktus', x: 0, y: 0, z: -0.6, yaw: 0 },
    { id: 'kaktus2', part: 'kaktus', x: 0.35, y: 0, z: -0.6, yaw: 0 },
    // Keeps the steel ball off the robot when it bounces back from dominoes at the clock
    { id: 'kaktus3', part: 'kaktus', x: 1.15, y: 0, z: -0.35, yaw: 0 },
    { id: 'rampe', part: 'rampe', x: 0.55, y: 0, z: 0.5, yaw: 0, params: { groesse: 'klein' } },
    { id: 'kugel', part: 'stahlkugel', x: 0.45, y: 0.1, z: 0.5, yaw: 0 },
    { id: 'wecker', part: 'wecker', x: 0.95, y: 0, z: 0.5, yaw: 0, params: { sekunden: 10, ausgang: 'rot', channel: 'gelb' } },
  ],
  inventory: [{ part: 'giesskanne', count: 1 }, { part: 'dominokurve', count: 1 }, { part: 'dominoreihe', count: 1 }],
  solution: [
    { part: 'dominoreihe', x: -0.55, y: 0, z: 0.4, yaw: 0 },
    { part: 'dominokurve', x: -0.25, y: 0, z: 0.4, yaw: 0, params: { richtung: 'links' } },
    { part: 'giesskanne', x: -0.25, y: 0, z: 0.05, yaw: 90 },
  ],
  hints: [
    'Der erste Knall wirft die Dominos um und ruft die Gießkanne. Bis das Wasser fällt, ist der Funke schon weiter.',
    'Gieß nicht dort, wo das Feuer gerade ist, sondern dort, wo es gleich ankommt. Wer später abbiegt, ist ihm voraus.',
    'Eine Dominoreihe verlängert vorn die Steine nach rechts. Dann biegt die Dominokurve nach hinten ab, und dahinter steht die Gießkanne, die Tülle zur Zündschnur.',
  ],
  parParts: 3, timeout: 18,
  camera: { target: [0, 0.1, 0], azimuth: -6, polar: 52, distance: 2.5 },
};
