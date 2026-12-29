import type { LevelDef } from '../../sim/types.ts';

const rail = (id: string, x: number, y: number, z: number) => ({ id, part: 'schiene', x, y, z, yaw: 0 });
const row = (id: string, x: number, z: number, yaw: number) => ({ id, part: 'dominoreihe', x, y: 0, z, yaw });

/**
 * Idea: a ball stops dead at a flat wall and glances off a slanting one. The wooden block, turned onto its edge, parts the
 * two balls to the left and to the right.
 * Traps: the block put down straight, where both balls stop; the cushion, which sends both to the same side.
 */
export const level24: LevelDef = {
  n: 24, world: 'werkstatt', title: 'Die spitze Seite',
  goalText: 'Schalte die Lampe ein und weck den Blechroboter.',
  story: 'Auf einer alten Burg steht der Turm schräg zur Mauer. Ich hielt das für Pfusch am Bau. Die Angreifer haben das seinerzeit auch gedacht.',
  goal: [{ part: 'lampe', state: 'done' }, { part: 'roboter', state: 'done' }],
  fixed: [
    { id: 'kugel1', part: 'stahlkugel', x: -1.1, y: 0.15, z: -0.05, yaw: 0 }, { id: 'kugel2', part: 'stahlkugel', x: -1.1, y: 0.15, z: 0.05, yaw: 0 },
    rail('hinten1', -1, 0.1, -0.05), rail('hinten2', -0.7, 0.05, -0.05), rail('hinten3', -0.4, 0, -0.05),
    rail('vorn1', -1, 0.1, 0.05), rail('vorn2', -0.7, 0.05, 0.05), rail('vorn3', -0.4, 0, 0.05),
    // long rows on both sides, so that the block may stand anywhere between the tracks
    row('reiheH1', -0.05, -0.4, 0), row('reiheH2', 0.25, -0.4, 0), row('reiheH3', 0.55, -0.4, 0),
    row('reiheV1', -0.05, 0.4, 0), row('reiheV2', 0.25, 0.4, 0), row('reiheV3', 0.55, 0.4, 0),
    { id: 'schalter', part: 'schalter', x: 0.8, y: 0, z: -0.4, yaw: 0, params: { channel: 'gelb' } },
    { id: 'lampe', part: 'lampe', x: 1.05, y: 0, z: -0.45, yaw: 0, params: { channel: 'gelb' } },
    { id: 'roboter', part: 'roboter', x: 0.8, y: 0, z: 0.4, yaw: 0 },
  ],
  inventory: [{ part: 'bande', count: 1 }, { part: 'klotz', count: 1 }],
  solution: [{ part: 'klotz', x: 0.2, y: 0, z: 0, yaw: 45 }],
  hints: [
    'Eine flache Wand hält die Stahlkugeln auf. An einer Ecke rutschen sie vorbei.',
    'Dreh den Holzklotz so, dass eine Ecke zu den Kugeln zeigt.',
    'Der Holzklotz liegt hinter dem Ende der Schienen, genau in der Mitte zwischen beiden Bahnen. Eine Ecke zeigt zu den Schienen.',
  ],
  parParts: 1, timeout: 10,
  camera: { target: [0, 0.05, 0], azimuth: 10, polar: 50, distance: 2.05 },
};
