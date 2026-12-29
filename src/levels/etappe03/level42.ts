import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: fire runs up every side arm of a fuse. One wet spot closes an arm, the main stream runs on.
 * Trap: watering the main stream; then the weight stays on its rope.
 */
export const level42: LevelDef = {
  n: 42, world: 'kueche', title: 'Der Nebenfluss',
  goalText: 'Bring die Murmel in den Korb.',
  story: 'Der Fluss hier sammelt das Wasser aus allen Nebenflüssen ein. Eine Zündschnur macht es umgekehrt, sie schickt ihr Feuer in jeden Seitenarm. Ich habe es zu spät gemerkt.',
  goal: [{ part: 'korb', state: 'done' }],
  fixed: [
    // The main stream runs along the back to the left and down to the rope of the weight
    { id: 'zuender', part: 'kerze', x: 0.7, y: 0, z: -0.45, yaw: 0, params: { an: true } },
    { id: 'haupt1', part: 'zuendschnur', x: 0.5, y: 0, z: -0.45, yaw: 0 },
    { id: 'haupt2', part: 'zuendschnur', x: 0.2, y: 0, z: -0.45, yaw: 0 },
    { id: 'haupt3', part: 'zuendschnur', x: -0.15, y: 0, z: -0.45, yaw: 0 },
    { id: 'bogen', part: 'zuendschnurkurve', x: -0.45, y: 0, z: -0.45, yaw: 180, params: { richtung: 'links' } },
    { id: 'haupt4', part: 'zuendschnur', x: -0.45, y: 0, z: -0.15, yaw: 90 },
    // The side arm runs to a firecracker next to the waiting marble
    { id: 'arm', part: 'zuendschnur', x: 0.35, y: 0, z: -0.3, yaw: 90 },
    { id: 'frosch', part: 'knallfrosch', x: 0.35, y: 0, z: -0.1, yaw: 0 },
    // Without it the starter ball can shove the firecracker away from its fuse, or the Bande serve the marble as a rail:
    // both do without the can.
    { id: 'sperre', part: 'klotz', x: 0.55, y: 0, z: -0.1, yaw: 0 },
    // Weight, seesaw, basket
    { id: 'galgen', part: 'haengegewicht', x: -0.35, y: 0, z: 0.05, yaw: 0 },
    { id: 'wippe', part: 'wippe', x: 0.1, y: 0, z: 0.05, yaw: 0 },
    { id: 'murmel', part: 'murmel', x: 0.35, y: 0.05, z: 0.05, yaw: 0 },
    { id: 'korb', part: 'korb', x: 0.9, y: 0, z: 0.05, yaw: 0, params: { anzahl: 1 } },
    // The starter ball for the can, down the right edge towards the back
    { id: 'rampe', part: 'rampe', x: 1.1, y: 0, z: 0.3, yaw: 90, params: { groesse: 'klein' } },
    { id: 'kugel', part: 'stahlkugel', x: 1.1, y: 0.1, z: 0.4, yaw: 0 },
  ],
  inventory: [{ part: 'giesskanne', count: 1 }, { part: 'bande', count: 1 }],
  solution: [
    { part: 'giesskanne', x: 0.6, y: 0, z: -0.3, yaw: 180 },
    { part: 'bande', x: 1.1, y: 0, z: -0.35, yaw: 45 },
  ],
  hints: [
    'Am Abzweig läuft das Feuer in beide Arme. Der kurze endet am Knallfrosch, und der pustet die Murmel weg, bevor das Gewicht fällt.',
    'Was nass ist, brennt nicht. Gieß den kurzen Arm, aber lass den langen trocken, denn der muss das Seil durchbrennen.',
    'Die Gießkanne steht rechts vom kurzen Arm, hinter dem Korb, und schaut nach links. Die Bande steht hinten rechts schräg in der Bahn der Stahlkugel und lenkt sie gegen die Platte der Kanne.',
  ],
  parParts: 2, timeout: 18,
  camera: { target: [0.1, 0.12, 0], azimuth: 0, polar: 54, distance: 2.5 },
};
