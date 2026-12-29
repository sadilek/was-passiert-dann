import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: the wind does not push the rubber ball anywhere, it holds it back. Take the bowling ball off the plate and the
 * fan runs down, and the ball comes by itself.
 * Trap: the marble sent against the bowling ball bounces off, it is far too light.
 */
export const level37: LevelDef = {
  n: 37, world: 'dachboden', title: 'Flaute',
  goalText: 'Bring das Grammophon zum Spielen.',
  story: 'Am Strand stand ein Mann schräg gegen den Wind gelehnt und fand sich sehr stark. Dann kam die Flaute.',
  goal: [{ part: 'grammophon', state: 'done' }],
  fixed: [
    // Close to the switch: a glove between the two would keep the wind off and let the ball go.
    { id: 'ventilator', part: 'ventilator', x: -0.8, y: 0, z: -0.35, yaw: 0, params: { channel: 'rot' } },
    { id: 'schalter', part: 'schalter', x: -0.6, y: 0, z: -0.35, yaw: 180, params: { channel: 'blau' } },
    { id: 'bahn1', part: 'schiene', x: -0.3, y: 0, z: -0.35, yaw: 180 },
    { id: 'bahn2', part: 'schiene', x: 0, y: 0.05, z: -0.35, yaw: 180 },
    { id: 'bahn3', part: 'schiene', x: 0.3, y: 0.1, z: -0.35, yaw: 180 },
    { id: 'gummiball', part: 'gummiball', x: 0.15, y: 0.1, z: -0.35, yaw: 0 },
    { id: 'platte', part: 'druckplatte', x: 0.55, y: 0, z: 0, yaw: 0, params: { gewicht: 3, channel: 'rot' } },
    { id: 'bowlingkugel', part: 'bowlingkugel', x: 0.55, y: 0, z: 0, yaw: 0 },
    { id: 'murmel', part: 'murmel', x: -1.05, y: 0.1, z: 0.45, yaw: 0 },
    { id: 'band1', part: 'foerderband', x: -0.85, y: 0, z: 0.45, yaw: 0, params: { dauer: true } },
    { id: 'band2', part: 'foerderband', x: -0.35, y: 0, z: 0.45, yaw: 0, params: { dauer: true } },
    { id: 'bahn4', part: 'rampe', x: 0.05, y: 0, z: 0.45, yaw: 0, params: { groesse: 'klein' } },
    // Otherwise the marble sets off a glove that stands crosswise in its way.
    { id: 'zaun', part: 'bande', x: 0.2, y: 0, z: 0.35, yaw: 90 },
    { id: 'grammophon', part: 'grammophon', x: 1.0, y: 0, z: -0.35, yaw: 0, params: { channel: 'blau' } },
  ],
  inventory: [{ part: 'dominokurve', count: 1, params: { richtung: 'links' } }, { part: 'boxhandschuh', count: 1 }],
  solution: [
    { part: 'dominokurve', x: 0.55, y: 0, z: 0.45, yaw: 0, params: { richtung: 'links' } },
    { part: 'boxhandschuh', x: 0.55, y: 0, z: 0.2, yaw: 90 },
  ],
  hints: [
    'Der Gummiball will die Bahn hinunter zum Schalter. Nur der Ventilator hält ihn auf.',
    'Der Ventilator hat Strom, solange die Bowlingkugel auf der Druckplatte liegt. Für die Murmel ist sie zu schwer, für den Boxhandschuh nicht.',
    'Stell den Boxhandschuh vorn an die Bowlingkugel, so dass er sie nach hinten vom Tisch schlägt. Davor kommt die Dominokurve, mit einem Ende in die Bahn der Murmel.',
  ],
  parParts: 2, timeout: 16,
  camera: { target: [0, 0.12, 0], azimuth: -12, polar: 52, distance: 2.6 },
};
