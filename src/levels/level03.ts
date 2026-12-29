import type { LevelDef } from '../sim/types.ts';

/**
 * Idea: angle in = angle out. The gate in the wall is 59 mm wide and the ball 70 mm: one bumper in front of it looks like
 * the solution and is not. Two bumpers send the ball around the wall into the row of giants.
 */
export const level03: LevelDef = {
  n: 3, world: 'werkstatt', title: 'Über Bande',
  goalText: 'Bring die Glocke hinter der Mauer zum Läuten.',
  story: 'Die Lücke in der Mauer ist einen Zentimeter zu schmal. Das war keine Absicht, aber ich behaupte es seither. Wer zur Glocke will, geht außen herum.',
  goal: [{ part: 'glocke', state: 'done' }],
  fixed: [
    { id: 'murmel', part: 'murmel', x: -0.05, y: 0.35, z: -0.55, yaw: 0 },
    { id: 'anlauf', part: 'schiene', x: -0.15, y: 0.3, z: -0.55, yaw: 180 },
    { id: 'kiste1', part: 'podest', x: -0.45, y: 0, z: -0.55, yaw: 0, params: { hoehe: 0.3 } },
    { id: 'kiste2', part: 'podest', x: -0.75, y: 0, z: -0.55, yaw: 0, params: { hoehe: 0.3 } },
    { id: 'reihe', part: 'dominoreihe', x: -0.6, y: 0.3, z: -0.55, yaw: 180 },
    { id: 'kugel', part: 'stahlkugel', x: -0.8, y: 0.3, z: -0.55, yaw: 0 },
    { id: 'bahn1', part: 'kurve', x: -1.05, y: 0.2, z: -0.55, yaw: 180, params: { richtung: 'links' } },
    { id: 'bahn2', part: 'schiene', x: -1.05, y: 0.15, z: -0.25, yaw: 270 },
    { id: 'bahn3', part: 'schiene', x: -1.05, y: 0.1, z: 0.05, yaw: 270 },
    { id: 'bahn4', part: 'kurve', x: -1.05, y: 0.05, z: 0.35, yaw: 270, params: { richtung: 'links' } },
    { id: 'bahn5', part: 'schiene', x: -0.75, y: 0, z: 0.35, yaw: 0 },
    { id: 'mauer1', part: 'podest', x: -0.7, y: 0, z: -0.3, yaw: 90, params: { hoehe: 0.1 } },
    { id: 'mauer2', part: 'podest', x: -0.8, y: 0, z: -0.05, yaw: 0, params: { hoehe: 0.1 } },
    { id: 'tor1', part: 'klotz', x: -0.55, y: 0, z: -0.05, yaw: 45 },
    { id: 'tor2', part: 'klotz', x: -0.35, y: 0, z: -0.05, yaw: 45 },
    { id: 'mauer3', part: 'podest', x: -0.1, y: 0, z: -0.05, yaw: 0, params: { hoehe: 0.1 } },
    { id: 'mauer4', part: 'podest', x: 0.2, y: 0, z: -0.05, yaw: 0, params: { hoehe: 0.1 } },
    { id: 'mauer5', part: 'podest', x: 0.5, y: 0, z: -0.05, yaw: 0, params: { hoehe: 0.1 } },
    { id: 'glocke', part: 'glocke', x: -0.45, y: 0, z: -0.25, yaw: 0 },
    { id: 'riese1', part: 'dominoriese', x: 0.6, y: 0, z: -0.25, yaw: 0 },
    { id: 'riese2', part: 'dominoriese', x: 0.4, y: 0, z: -0.25, yaw: 0 },
    { id: 'riese3', part: 'dominoriese', x: 0.2, y: 0, z: -0.25, yaw: 0 },
    { id: 'riese4', part: 'dominoriese', x: 0, y: 0, z: -0.25, yaw: 0 },
    { id: 'riese5', part: 'dominoriese', x: -0.2, y: 0, z: -0.25, yaw: 0 },
  ],
  inventory: [{ part: 'bande', count: 2 }],
  solution: [
    { part: 'bande', x: 1, y: 0, z: 0.35, yaw: 135 },
    { part: 'bande', x: 0.95, y: 0, z: -0.3, yaw: 45 },
  ],
  hints: [
    'Durch die Lücke passt die Kugel nicht. Aber die Mauer hat ein Ende, und dahinter stehen die Riesen.',
    'Eine Bande im Winkel von 45 Grad lenkt die Kugel genau um die Ecke. Zwei davon machen aus „hin“ ein „zurück“.',
    'Die erste Bande rechts vorn in die Bahn der Kugel, schräg, sodass sie nach hinten abbiegt. Die zweite dahinter auf Höhe der Riesen, andersherum gedreht.',
  ],
  parParts: 2, timeout: 16,
  camera: { target: [0.03, 0.06, 0], azimuth: 6, polar: 40, distance: 2.5 },
};
