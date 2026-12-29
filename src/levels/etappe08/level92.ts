import type { LevelDef } from '../../sim/types.ts';

/**
 * Three clocks side by side on a ski jump, all wound by the same switch, and three baskets at different distances. Idea: the
 * same push carries the lightest ball the farthest.
 */
export const level92: LevelDef = {
  n: 92, world: 'kueche', title: 'Skispringen',
  goalText: 'Bring in jeden Korb eine Kugel.',
  story: 'Drei Brüder sprangen von derselben Schanze, und jeder bekam denselben Schubs. Der Leichteste landete im Nachbardorf.',
  goal: [{ part: 'korb1', state: 'done' }, { part: 'korb2', state: 'done' }, { part: 'korb3', state: 'done' }],
  fixed: [
    { id: 'schanze1', part: 'podest', x: -0.45, y: 0, z: -0.2, yaw: 0, params: { hoehe: 0.4 } },
    { id: 'schanze2', part: 'podest', x: -0.45, y: 0, z: 0, yaw: 0, params: { hoehe: 0.4 } },
    { id: 'schanze3', part: 'podest', x: -0.45, y: 0, z: 0.2, yaw: 0, params: { hoehe: 0.4 } },
    { id: 'uhr1', part: 'kuckucksuhr', x: -0.55, y: 0.4, z: -0.2, yaw: 0, params: { channel: 'rot', sekunden: 3 } },
    { id: 'uhr2', part: 'kuckucksuhr', x: -0.55, y: 0.4, z: 0, yaw: 0, params: { channel: 'rot', sekunden: 3 } },
    { id: 'uhr3', part: 'kuckucksuhr', x: -0.55, y: 0.4, z: 0.2, yaw: 0, params: { channel: 'rot', sekunden: 3 } },
    { id: 'wand1', part: 'klotz', x: -0.35, y: 0.4, z: -0.3, yaw: 0 },
    { id: 'wand2', part: 'klotz', x: -0.35, y: 0.4, z: -0.1, yaw: 0 },
    { id: 'wand3', part: 'klotz', x: -0.35, y: 0.4, z: 0.1, yaw: 0 },
    { id: 'wand4', part: 'klotz', x: -0.35, y: 0.4, z: 0.3, yaw: 0 },
    { id: 'korb1', part: 'korb', x: 0.15, y: 0, z: -0.2, yaw: 0, params: { anzahl: 1 } },
    { id: 'korb2', part: 'korb', x: 0.4, y: 0, z: 0, yaw: 0, params: { anzahl: 1 } },
    { id: 'korb3', part: 'korb', x: -0.05, y: 0, z: 0.2, yaw: 0, params: { anzahl: 1 } },
    { id: 'rampe', part: 'rampe', x: -0.9, y: 0, z: 0.35, yaw: 90, params: { groesse: 'klein' } },
    { id: 'start', part: 'murmel', x: -0.9, y: 0.1, z: 0.45, yaw: 0 },
    { id: 'schalter', part: 'schalter', x: -0.9, y: 0, z: -0.1, yaw: 90, params: { channel: 'rot' } },
  ],
  inventory: [{ part: 'gummiball', count: 1 }, { part: 'murmel', count: 1 }, { part: 'stahlkugel', count: 1 }],
  solution: [
    { part: 'murmel', x: -0.4, y: 0.4, z: -0.2, yaw: 0 },
    { part: 'gummiball', x: -0.4, y: 0.4, z: 0, yaw: 0 },
    { part: 'stahlkugel', x: -0.4, y: 0.4, z: 0.2, yaw: 0 },
  ],
  hints: [
    'Alle drei Türen gehen gleichzeitig auf, und jeder Kuckuck schubst gleich fest. Die Körbe stehen aber verschieden weit weg.',
    'Derselbe Schubs bringt eine leichte Kugel weit und eine schwere kaum vom Fleck.',
    'Der Gummiball ist am leichtesten und gehört vor den Korb, der am weitesten weg steht. Die Stahlkugel gehört vor den nächsten, die Murmel vor den mittleren. Sie liegen oben zwischen den Klötzen, direkt vor den Türen.',
  ],
  parParts: 3,
  camera: { target: [-0.2, 0.15, 0.05], azimuth: 58, polar: 55, distance: 2.6 },
  timeout: 14,
};
