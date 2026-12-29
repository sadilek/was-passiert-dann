import type { LevelDef } from '../sim/types.ts';

/**
 * Staircase of cabinets the rubber ball hops down. The last one carries the alarm clock: on the table, the steel ball could
 * bounce off a badly placed part and hit it directly.
 */
const steps: [number, number][] = [[-0.75, 0.4], [-0.45, 0.4], [-0.15, 0.3], [0.15, 0.2], [0.45, 0.1], [0.75, 0.1]];

/**
 * Idea: a cable carries an effect across the table. The blue pair shows how it works, the red pair has to be built.
 * Trap: the fan on the table top only cools the cabinet; the wind has to be up where the ball is.
 */
export const level09: LevelDef = {
  n: 9, world: 'kueche', title: 'Durchzug',
  goalText: 'Bring die Lampe zum Leuchten.',
  story: 'In dieser Küche zieht es seit jeher. Andere hätten die Fenster abgedichtet. Ich habe einen Ball oben auf die Treppe gelegt.',
  goal: [{ part: 'lampe', state: 'done' }],
  fixed: [
    { id: 'kugel', part: 'stahlkugel', x: -1.05, y: 0.25, z: 0.05, yaw: 0 },
    { id: 'bahn1', part: 'schiene', x: -1.05, y: 0.2, z: 0.1, yaw: 270 },
    { id: 'bahn2', part: 'kurve', x: -1.05, y: 0.15, z: 0.4, yaw: 270, params: { richtung: 'links' } },
    { id: 'bahn3', part: 'schiene', x: -0.75, y: 0.1, z: 0.4, yaw: 0 },
    { id: 'bahn4', part: 'schiene', x: -0.45, y: 0.05, z: 0.4, yaw: 0 },
    { id: 'reihe1', part: 'dominoreihe', x: -0.05, y: 0, z: 0.4, yaw: 0 },
    { id: 'reihe2', part: 'dominoreihe', x: 0.25, y: 0, z: 0.4, yaw: 0 },
    { id: 'reihe3', part: 'dominoreihe', x: 0.55, y: 0, z: 0.4, yaw: 0 },
    { id: 'bogen', part: 'dominokurve', x: 0.85, y: 0, z: 0.4, yaw: 0, params: { richtung: 'links' } },
    ...steps.map(([x, hoehe], i) => ({ id: `stufe${i + 1}`, part: 'podest', x, y: 0, z: -0.3, yaw: 0, params: { hoehe } })),
    { id: 'ball', part: 'gummiball', x: -0.85, y: 0.4, z: -0.3, yaw: 0 },
    { id: 'wecker', part: 'wecker', x: 0.8, y: 0.1, z: -0.3, yaw: 0, params: { channel: 'blau', sekunden: 2, ausgang: 'blau' } },
    { id: 'lampe', part: 'lampe', x: 1, y: 0, z: -0.45, yaw: 0, params: { channel: 'blau' } },
  ],
  inventory: [
    { part: 'schalter', count: 1, params: { channel: 'rot' } }, { part: 'ventilator', count: 1, params: { channel: 'rot' } },
    { part: 'podest', count: 1 },
  ],
  solution: [
    { part: 'schalter', x: 0.85, y: 0, z: 0.15, yaw: 90, params: { channel: 'rot' } },
    { part: 'podest', x: -1.05, y: 0, z: -0.3, yaw: 0, params: { hoehe: 0.4 } },
    { part: 'ventilator', x: -1.05, y: 0.4, z: -0.3, yaw: 0, params: { channel: 'rot' } },
  ],
  hints: [
    'Der rote Schalter und der Ventilator gehören zusammen, egal, wie weit sie auseinanderstehen. Das Kabel kennt den Weg.',
    'Ein Ventilator auf dem Tisch kühlt nur die Podeste. Der Wind muss dorthin, wo der Ball liegt.',
    'Links neben die Treppe kommt das Podest, 40 cm hoch, darauf der Ventilator. Er bläst nach rechts. Vorn rechts schließt die Dominokurve an die Reihe an, und dahinter steht der Schalter.',
  ],
  parParts: 3, timeout: 12,
  camera: { target: [0, 0.18, 0], azimuth: 10, polar: 55, distance: 2.6 },
};
