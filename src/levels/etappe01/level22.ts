import type { LevelDef } from '../../sim/types.ts';

const quay = (id: string, x: number, z: number, hoehe: number, yaw = 0) => ({ id, part: 'podest', x, y: 0, z, yaw, params: { hoehe } });
const bollard = (id: string, x: number, y: number, z: number) => ({ id, part: 'klotz', x, y, z, yaw: 0 });

/**
 * Idea: a giant domino that has fallen over is a bridge. The heavy ball knocks its own gangway down and rolls across it.
 * Traps: a giant that falls sideways, or one that stands on the far side. The bollards show where a gangway stands.
 */
export const level22: LevelDef = {
  n: 22, world: 'werkstatt', title: 'Landungsbrücke',
  goalText: 'Weck mit der Bowlingkugel den Blechroboter.',
  story: 'Im Hafen fehlte zwischen Kai und Schiff die Brücke. Dort stand nur ein langes Brett, und alle gingen höflich daran vorbei. Bis auf einen.',
  goal: [{ part: 'roboter', state: 'done' }],
  fixed: [
    { id: 'kugel', part: 'bowlingkugel', x: -0.8, y: 0.85, z: -0.55, yaw: 0 },
    { id: 'anlauf1', part: 'rampe', x: -0.8, y: 0.6, z: -0.4, yaw: 270, params: { groesse: 'gross' } },
    quay('stufe1', -0.8, -0.05, 0.4), bollard('poller1', -0.95, 0.4, -0.05), bollard('poller2', -0.65, 0.4, -0.05),
    quay('kai1', -0.8, 0.35, 0.4),
    // keeps a ball that has dropped into the ditch from creeping across the table to the robot
    { id: 'kaktus1', part: 'kaktus', x: -0.55, y: 0, z: 0.15, yaw: 0 },
    { id: 'ecke', part: 'bande', x: -0.8, y: 0.4, z: 0.45, yaw: 45 },
    { id: 'anlauf2', part: 'rampe', x: -0.5, y: 0.3, z: 0.35, yaw: 0, params: { groesse: 'klein' } },
    // poller3 is two blocks high: a ball that came off the first gangway askew flew over a single one and across the table into the dominoes
    quay('stufe2', -0.25, 0.35, 0.1, 90), bollard('poller3', -0.25, 0.1, 0.2), bollard('poller4', -0.25, 0.1, 0.5), bollard('poller3b', -0.25, 0.2, 0.2),
    quay('kai2', 0.2, 0.35, 0.1),
    { id: 'auslauf', part: 'rampe', x: 0.5, y: 0, z: 0.35, yaw: 0, params: { groesse: 'klein' } },
    // a long row of dominoes takes the push around the table to the robot
    { id: 'reihe1', part: 'dominokurve', x: 0.85, y: 0, z: 0.35, yaw: 0, params: { richtung: 'links' } }, { id: 'reihe2', part: 'dominoreihe', x: 0.85, y: 0, z: 0.05, yaw: 90 },
    { id: 'reihe3', part: 'dominoreihe', x: 0.85, y: 0, z: -0.25, yaw: 90 }, { id: 'reihe4', part: 'dominokurve', x: 0.85, y: 0, z: -0.55, yaw: 90, params: { richtung: 'links' } },
    { id: 'reihe5', part: 'dominoreihe', x: 0.55, y: 0, z: -0.55, yaw: 180 }, { id: 'reihe6', part: 'dominoreihe', x: 0.25, y: 0, z: -0.55, yaw: 180 },
    { id: 'kaktus2', part: 'kaktus', x: 1.15, y: 0, z: 0.35, yaw: 0 },
    // A giant at the very edge of the first step fell by itself and threw the ball out of the ditch, straight at the robot.
    { id: 'zaun', part: 'bande', x: -0.25, y: 0, z: -0.35, yaw: 45 },
    { id: 'roboter', part: 'roboter', x: -0.05, y: 0, z: -0.55, yaw: 0 },
  ],
  inventory: [{ part: 'dominoriese', count: 2 }],
  solution: [
    { part: 'dominoriese', x: -0.8, y: 0.4, z: -0.05, yaw: 270 },
    { part: 'dominoriese', x: -0.25, y: 0.1, z: 0.35, yaw: 0 },
  ],
  hints: [
    'Die Bowlingkugel fällt zweimal in einen Graben. Ein Riesendomino ist länger als jeder Graben.',
    'Stell die Riesen vor die Gräben, zwischen die Holzklötze. Die Bowlingkugel wirft sie um und rollt darüber.',
    'Ein Riese steht hinten links auf der hohen Stufe zwischen den Klötzen, der andere vorn auf der niedrigen. Beide schauen in die Richtung, in die die Kugel rollt.',
  ],
  parParts: 2, timeout: 12,
  camera: { target: [-0.05, 0.25, -0.05], azimuth: 18, polar: 54, distance: 2.4 },
};
