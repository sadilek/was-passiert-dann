import type { LevelDef } from '../sim/types.ts';

/**
 * Idea: put parts down, turn one of them, press start. Ball and bell are neighbours, the chain runs once around the table.
 * Both gaps are 5 cm longer than a row, so every sensible spot works.
 */
export const level01: LevelDef = {
  n: 1, world: 'werkstatt', title: 'Der erste Stein',
  goalText: 'Bring die Glocke zum Läuten.',
  story: 'Die Glocke steht direkt unter der Kugel. Ich habe mich trotzdem für den schöneren Weg entschieden, einmal um den Tisch. Zwei Reihen fehlten noch, dann war der Tee fertig.',
  goal: [{ part: 'glocke', state: 'done' }],
  fixed: [
    { id: 'kugel', part: 'stahlkugel', x: -0.05, y: 0.35, z: -0.45, yaw: 0 },
    { id: 'bahn1', part: 'schiene', x: -0.15, y: 0.3, z: -0.45, yaw: 180 },
    { id: 'bahn2', part: 'schiene', x: -0.45, y: 0.25, z: -0.45, yaw: 180 },
    { id: 'bahn3', part: 'schiene', x: -0.75, y: 0.2, z: -0.45, yaw: 180 },
    { id: 'bahn4', part: 'kurve', x: -1.05, y: 0.15, z: -0.45, yaw: 180, params: { richtung: 'links' } },
    { id: 'bahn5', part: 'schiene', x: -1.05, y: 0.1, z: -0.15, yaw: 270 },
    { id: 'bahn6', part: 'schiene', x: -1.05, y: 0.05, z: 0.15, yaw: 270 },
    { id: 'bahn7', part: 'kurve', x: -1.05, y: 0, z: 0.45, yaw: 270, params: { richtung: 'links' } },
    { id: 'reihe1', part: 'dominoreihe', x: -0.55, y: 0, z: 0.45, yaw: 0 },
    // Gap: -0.25 or -0.20 / 0.45
    { id: 'reihe2', part: 'dominoreihe', x: 0.1, y: 0, z: 0.45, yaw: 0 },
    { id: 'reihe3', part: 'dominoreihe', x: 0.4, y: 0, z: 0.45, yaw: 0 },
    { id: 'reihe4', part: 'dominoreihe', x: 0.7, y: 0, z: 0.45, yaw: 0 },
    { id: 'kurve1', part: 'dominokurve', x: 1, y: 0, z: 0.45, yaw: 0, params: { richtung: 'links' } },
    // Gap: 1.0 / 0.15 or 0.10
    { id: 'reihe5', part: 'dominoreihe', x: 1, y: 0, z: -0.2, yaw: 90 },
    { id: 'kurve2', part: 'dominokurve', x: 1, y: 0, z: -0.5, yaw: 90, params: { richtung: 'links' } },
    { id: 'reihe6', part: 'dominoreihe', x: 0.7, y: 0, z: -0.5, yaw: 180 },
    { id: 'murmel', part: 'murmel', x: 0.5, y: 0, z: -0.5, yaw: 0 },
    { id: 'glocke', part: 'glocke', x: -0.05, y: 0, z: -0.5, yaw: 0 },
  ],
  inventory: [{ part: 'dominoreihe', count: 2 }],
  solution: [
    { part: 'dominoreihe', x: -0.25, y: 0, z: 0.45, yaw: 0 },
    { part: 'dominoreihe', x: 1, y: 0, z: 0.1, yaw: 90 },
  ],
  hints: [
    'Folge den Steinen vom Ende der Kugelbahn an. An zwei Stellen fällt der letzte Stein ins Leere.',
    'In jede Lücke passt genau eine Reihe. Die rechte Lücke liegt quer, also dreh die Reihe vorher.',
    'Eine Reihe vorn in die Lücke, längs zur Tischkante. Die zweite rechts, um 90 Grad gedreht, zwischen die beiden Kurven.',
  ],
  parParts: 2, timeout: 14,
  camera: { target: [0, 0.06, 0], azimuth: 6, polar: 50, distance: 2.6 },
};
