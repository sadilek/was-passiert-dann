import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: a goal can be a trigger. The rocket is not the end: at lift-off it blows away whatever is light. The rubber ball waits next to it and
 * rolls round the corner to the bell.
 */
export const level107: LevelDef = {
  n: 107, world: 'labor', title: 'Rückenwind',
  goalText: 'Lass die Rakete steigen und bring das Grammophon zum Spielen.',
  story: 'An der Themse gab es Feuerwerk. Als die erste Rakete stieg, flog auch der Hut des Herrn neben mir. Er war als Zweiter oben.',
  goal: [{ part: 'rakete', state: 'done' }, { part: 'grammophon', state: 'done' }],
  fixed: [
    { id: 'startrampe', part: 'rampe', x: -1.05, y: 0, z: 0.35, yaw: 0, params: { groesse: 'klein' } },
    { id: 'startkugel', part: 'stahlkugel', x: -1.15, y: 0.1, z: 0.35, yaw: 0 },
    { id: 'streichholz', part: 'streichholz', x: -0.65, y: 0, z: 0.35, yaw: 0 },
    { id: 'schnur', part: 'zuendschnur', x: -0.4, y: 0, z: 0.35, yaw: 0 },
    { id: 'rakete', part: 'rakete', x: -0.15, y: 0, z: 0.35, yaw: 0 },
    { id: 'schalter', part: 'schalter', x: 0.75, y: 0, z: -0.2, yaw: 90, params: { channel: 'gruen' } },
    // Stands in the straight way from the rocket to the switch
    { id: 'grammophon', part: 'grammophon', x: 0.35, y: 0, z: -0.05, yaw: 0, params: { channel: 'gruen' } },
  ],
  inventory: [{ part: 'gummiball', count: 1 }, { part: 'bande', count: 1 }],
  solution: [{ part: 'gummiball', x: 0, y: 0, z: 0.35, yaw: 0 }, { part: 'bande', x: 0.8, y: 0, z: 0.35, yaw: 135 }],
  hints: [
    'Wenn die Rakete abhebt, bläst sie alles weg, was leicht ist und neben ihr liegt.',
    'Der Gummiball rollt von der Rakete aus immer geradeaus. Zum Kippschalter muss er aber um die Ecke, und dafür gibt es die Bande.',
    'Leg den Gummiball rechts neben die Rakete. Stell die Bande vorn rechts in seine Bahn, schräg, damit der Ball nach hinten zum Kippschalter abbiegt.',
  ],
  parParts: 2,
  camera: { target: [0.08, 0.12, 0], azimuth: 8, polar: 50, distance: 2.55 },
  timeout: 14,
};
