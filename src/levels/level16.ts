import type { LevelDef } from '../sim/types.ts';

export const level16: LevelDef = {
  n: 16, world: 'labor', title: 'Gegenwind',
  goalText: 'Bring das Grammophon zum Spielen.',
  story: 'Kerze und Ventilator vertragen sich nicht. Ich habe sie weit auseinandergesetzt, wie bei Familienfeiern. Sie haben sich trotzdem gefunden.',
  goal: [{ part: 'grammophon', state: 'done' }],
  fixed: [
    { id: 'startrampe', part: 'rampe', x: -1.0, y: 0, z: 0.45, yaw: 0, params: { groesse: 'klein' } },
    { id: 'startkugel', part: 'stahlkugel', x: -1.1, y: 0.1, z: 0.45, yaw: 0 },
    { id: 'stein1', part: 'domino', x: -0.75, y: 0, z: 0.45, yaw: 0 },
    { id: 'stein2', part: 'domino', x: -0.7, y: 0, z: 0.45, yaw: 0 },
    { id: 'stein3', part: 'domino', x: -0.65, y: 0, z: 0.5, yaw: 0 },
    { id: 'stein4', part: 'domino', x: -0.6, y: 0, z: 0.5, yaw: 0 },
    { id: 'streichholz', part: 'streichholz', x: -0.45, y: 0, z: 0.5, yaw: 0 },
    { id: 'zweig1', part: 'domino', x: -0.65, y: 0, z: 0.4, yaw: 0 },
    { id: 'zweig2', part: 'domino', x: -0.6, y: 0, z: 0.35, yaw: 45 },
    { id: 'zweig3', part: 'domino', x: -0.55, y: 0, z: 0.3, yaw: 45 },
    { id: 'zweig4', part: 'domino', x: -0.5, y: 0, z: 0.25, yaw: 45 },
    { id: 'eis', part: 'eisblock', x: 0, y: 0, z: 0, yaw: 0 },
    { id: 'gummiball', part: 'gummiball', x: -0.1, y: 0, z: 0, yaw: 0 },
    { id: 'rampe', part: 'rampe', x: 0, y: 0, z: -0.2, yaw: 270, params: { groesse: 'klein' } },
    { id: 'stahlkugel', part: 'stahlkugel', x: 0, y: 0.1, z: -0.3, yaw: 0 },
    { id: 'ventilator', part: 'ventilator', x: -0.6, y: 0, z: 0, yaw: 0, params: { channel: 'rot' } },
    { id: 'reihe1', part: 'dominoreihe', x: 0.55, y: 0, z: 0.25, yaw: 270 },
    // Guard for the row: the steel ball, turned aside by the candle or the board, must not reach it without the switch and the fan. It stands
    // left of every way the rubber ball takes from a board near the one in the solution
    { id: 'gelaender', part: 'bande', x: 0.3, y: 0, z: 0.3, yaw: 0 },
    { id: 'kurve', part: 'dominokurve', x: 0.55, y: 0, z: 0.55, yaw: 270, params: { richtung: 'links' } },
    { id: 'reihe2', part: 'dominoreihe', x: 0.85, y: 0, z: 0.55, yaw: 0 },
    { id: 'schalter', part: 'schalter', x: 1.05, y: 0, z: 0.55, yaw: 0, params: { channel: 'gelb' } },
    { id: 'grammophon', part: 'grammophon', x: 1, y: 0, z: 0.05, yaw: 0, params: { channel: 'gelb' } },
  ],
  inventory: [
    { part: 'zuendschnur', count: 1 }, { part: 'zuendschnurkurve', count: 1 }, { part: 'kerze', count: 1, params: { an: false } },
    { part: 'schalter', count: 1, params: { channel: 'rot' } }, { part: 'bande', count: 1 }, { part: 'klotz', count: 1 },
  ],
  solution: [
    { part: 'zuendschnurkurve', x: -0.15, y: 0, z: 0.5, yaw: 0, params: { richtung: 'links' } },
    { part: 'zuendschnur', x: -0.15, y: 0, z: 0.2, yaw: 90 },
    { part: 'kerze', x: -0.1, y: 0, z: 0.1, yaw: 0, params: { an: false } },
    { part: 'schalter', x: 0, y: 0, z: 0.3, yaw: 270, params: { channel: 'rot' } },
    { part: 'bande', x: 0.6, y: 0, z: 0, yaw: 45 },
  ],
  hints: [
    'Sobald der Ventilator läuft, ist die Kerze aus. Läuft er zu früh, bleibt das Eis stehen.',
    'Das Eis hält zwei Kugeln fest, eine aus Gummi und eine aus Stahl. Die stählerne kann den Ventilator einschalten, und zwar erst, wenn die Kerze nicht mehr gebraucht wird.',
    'Kurve und Schnur führen vom Streichholz zur Kerze, die direkt am Eis steht. Der rote Schalter kommt vorn in die Bahn der Stahlkugel. Rechts lenkt die Bande den Gummiball nach vorn in die Dominos.',
  ],
  parParts: 5,
  camera: { target: [0, 0.08, 0.05], azimuth: 12, polar: 52, distance: 2.5 },
};
