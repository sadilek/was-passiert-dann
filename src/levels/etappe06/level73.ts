import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: the paternoster always lifts by the same half metre. Who gets in further up, gets out further up.
 * Trap: at the end of the track, on the table, there is plenty of room for it, but the exit is too low there.
 */
export const level73: LevelDef = {
  n: 73, world: 'werkstatt', title: 'Zwischenstock',
  goalText: 'Schick die Rakete los.',
  story: 'Der Aufzug im Rathaus fährt genau ein Stockwerk weit. Ich bin im Keller eingestiegen und im Erdgeschoss angekommen. Wer in den ersten Stock will, darf nicht im Keller anfangen.',
  goal: [{ part: 'rakete', state: 'done' }],
  fixed: [
    { id: 'bahn1', part: 'schiene', x: -1.05, y: 0.25, z: 0.2, yaw: 0 },
    { id: 'bahn2', part: 'schiene', x: -0.75, y: 0.2, z: 0.2, yaw: 0 },
    { id: 'murmel', part: 'murmel', x: -1.15, y: 0.3, z: 0.2, yaw: 0 },
    { id: 'rampe', part: 'rampe', x: -0.15, y: 0.05, z: 0.2, yaw: 0, params: { groesse: 'klein' } },
    { id: 'bahn3', part: 'schiene', x: 0.15, y: 0, z: 0.2, yaw: 0 },
    { id: 'band1', part: 'foerderband', x: -0.1, y: 0.55, z: 0.2, yaw: 0, params: { dauer: true } },
    { id: 'band2', part: 'foerderband', x: 0.4, y: 0.55, z: 0.2, yaw: 0, params: { dauer: true } },
    { id: 'turm1', part: 'podest', x: 0.8, y: 0, z: 0.2, yaw: 0, params: { hoehe: 0.4 } },
    { id: 'turm2', part: 'podest', x: 1.05, y: 0, z: 0.2, yaw: 90, params: { hoehe: 0.4 } },
    { id: 'turm3', part: 'podest', x: 0.8, y: 0.4, z: 0.2, yaw: 0, params: { hoehe: 0.2 } },
    { id: 'turm4', part: 'podest', x: 1.05, y: 0.4, z: 0.2, yaw: 90, params: { hoehe: 0.2 } },
    { id: 'streichholz', part: 'streichholz', x: 0.85, y: 0.6, z: 0.2, yaw: 0 },
    { id: 'rakete', part: 'rakete', x: 1.05, y: 0.6, z: 0.2, yaw: 0 },
  ],
  inventory: [{ part: 'paternoster', count: 1 }, { part: 'podest', count: 1, params: { hoehe: 0.2 } }, { part: 'schiene', count: 1 }],
  solution: [
    { part: 'podest', x: -0.45, y: 0, z: 0.2, yaw: 0, params: { hoehe: 0.2 } },
    { part: 'paternoster', x: -0.45, y: 0.2, z: 0.2, yaw: 0 },
  ],
  hints: [
    'Der Paternoster hebt die Murmel immer gleich weit, einen halben Meter. Steht er auf dem Tisch, kommt sie unter dem Förderband an.',
    'Wer weiter oben einsteigt, kommt auch weiter oben an. Schau dir die Lücke in der Bahn an.',
    'Stell das Podest in die Lücke der Bahn und den Paternoster obendrauf, mit der Tür zur Murmel. Dann steigt sie genau über dem Förderband aus.',
  ],
  parParts: 2, timeout: 20,
  camera: { target: [0, 0.3, 0], azimuth: -18, polar: 52, distance: 2.8 },
};
