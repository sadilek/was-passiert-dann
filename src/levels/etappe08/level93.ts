import type { LevelDef } from '../../sim/types.ts';

/** Cuckoo's egg: a machine that runs by itself; the only part is a marble, laid in the nest that already holds one. */
export const level93: LevelDef = {
  n: 93, world: 'kueche', title: 'Kuckucksei',
  goalText: 'Bring zwei Murmeln in den Korb.',
  story: 'Der echte Kuckuck baut kein Nest. Er sucht sich eines, in dem schon ein Ei liegt, legt seines dazu und fliegt fort. Den Rest machen die anderen.',
  goal: [{ part: 'korb', state: 'done' }],
  fixed: [
    { id: 'band', part: 'foerderband', x: -0.95, y: 0.15, z: 0.25, yaw: 0, params: { channel: 'gruen', dauer: true } },
    { id: 'kugel', part: 'stahlkugel', x: -1.15, y: 0.25, z: 0.25, yaw: 0 },
    { id: 'rampe', part: 'rampe', x: -0.45, y: 0, z: 0.25, yaw: 0, params: { groesse: 'gross' } },
    { id: 'matte', part: 'druckplatte', x: 0, y: 0, z: 0.25, yaw: 0, params: { channel: 'rot', gewicht: 0.2 } },
    { id: 'katapult', part: 'katapult', x: 0.5, y: 0, z: 0.25, yaw: 0, params: { spannung: 'mittel' } },
    { id: 'toaster', part: 'toaster', x: -0.2, y: 0, z: -0.25, yaw: 0, params: { channel: 'rot', wurf: 'vorn' } },
    { id: 'ei', part: 'murmel', x: -0.25, y: 0.2, z: -0.25, yaw: 0 },
    { id: 'korb', part: 'korb', x: 0.35, y: 0, z: -0.25, yaw: 0, params: { anzahl: 2 } },
  ],
  inventory: [{ part: 'murmel', count: 1 }],
  solution: [{ part: 'murmel', x: -0.15, y: 0.2, z: -0.25, yaw: 0 }],
  hints: [
    'Du musst nichts bauen. Irgendetwas auf dem Tisch wirft schon eine Murmel in den Korb.',
    'Schau dir beim ersten Versuch an, wo diese Murmel herkommt. Das Katapult ist es nicht, sein Löffel ist leer.',
    'Im Toaster liegt schon eine Murmel. Daneben ist noch ein Platz frei, und der ist für deine.',
  ],
  parParts: 1,
  camera: { target: [0, 0.15, 0], azimuth: 0, polar: 58, distance: 2.5 },
  timeout: 12,
};
