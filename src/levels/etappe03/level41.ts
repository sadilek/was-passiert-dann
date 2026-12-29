import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: a watering can waters exactly one spot in front of its spout.
 * Trap: straight on, at the end of the dominoes, there is room for the can, but a cactus gets the water.
 */
export const level41: LevelDef = {
  n: 41, world: 'kueche', title: 'Angegossen',
  goalText: 'Lass die Blume aufblühen.',
  story: 'Auf dem Balkon gegenüber wird jeden Morgen der Kaktus gegossen. Die Blume daneben schaut zu. An der Kanne liegt es nicht, nur daran, wo sie steht.',
  goal: [{ part: 'blume', state: 'done' }],
  fixed: [
    { id: 'rampe', part: 'rampe', x: -1.05, y: 0, z: 0.1, yaw: 90, params: { groesse: 'klein' } },
    { id: 'kugel', part: 'murmel', x: -1.05, y: 0.1, z: 0.2, yaw: 0 },
    { id: 'kurve', part: 'dominokurve', x: -1.05, y: 0, z: -0.25, yaw: 90, params: { richtung: 'rechts' } },
    { id: 'reiheA', part: 'dominoreihe', x: -0.75, y: 0, z: -0.25, yaw: 0 },
    { id: 'reiheB', part: 'dominoreihe', x: -0.45, y: 0, z: -0.25, yaw: 0 },
    { id: 'reiheC', part: 'dominoreihe', x: -0.15, y: 0, z: -0.25, yaw: 0 },
    { id: 'kaktus', part: 'kaktus', x: 0.55, y: 0, z: -0.25, yaw: 0 },
    { id: 'blume', part: 'blume', x: 0.15, y: 0, z: 0.4, yaw: 0, params: { licht: false } },
  ],
  inventory: [{ part: 'giesskanne', count: 1 }, { part: 'dominokurve', count: 1 }],
  solution: [
    { part: 'dominokurve', x: 0.15, y: 0, z: -0.25, yaw: 0, params: { richtung: 'rechts' } },
    { part: 'giesskanne', x: 0.15, y: 0, z: 0.1, yaw: 270 },
  ],
  hints: [
    'Geradeaus bekommt der Kaktus das Wasser. Die Dominos müssen die Gießkanne woanders anschubsen.',
    'Die Gießkanne gießt genau eine Stelle, ein kleines Stück vor ihrer Tülle. Mit der Dominokurve laufen die Steine um die Ecke, auf die Blume zu.',
    'Die Dominokurve schließt an die lange Reihe an und biegt nach vorn ab. Dahinter steht die Gießkanne, die Tülle zur Blume, sodass der letzte Stein gegen ihre Platte fällt.',
  ],
  parParts: 2, timeout: 12,
  camera: { target: [-0.1, 0.1, 0.05], azimuth: 10, polar: 56, distance: 2.3 },
};
