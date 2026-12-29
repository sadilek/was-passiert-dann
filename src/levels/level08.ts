import type { LevelDef } from '../sim/types.ts';

/**
 * Idea: effects add up, and a ramp also leads uphill if something hits hard enough. One marble is lighter than the car;
 * the second one has to climb to the basket. Only the boxing glove has the punch for that.
 * Trap: car in the basket, glove behind the marble, and it shoots off the cabinet right under the basket.
 */
export const level08: LevelDef = {
  n: 8, world: 'dachboden', title: 'Gegengewicht',
  goalText: 'Lass die Glocke auf dem Podest läuten.',
  story: 'Im Aufzug des Kontors stand: Höchstlast zwei Personen. Eine Mindestlast stand nirgends. Ich habe es herausgefunden, allein, zwischen zwei Etagen.',
  goal: [{ part: 'glocke', state: 'done' }],
  fixed: [
    { id: 'kugel', part: 'murmel', x: 0.55, y: 0.6, z: 0.4, yaw: 0 },
    { id: 'bahn1', part: 'schiene', x: 0.45, y: 0.55, z: 0.4, yaw: 180 },
    { id: 'bahn2', part: 'schiene', x: 0.15, y: 0.5, z: 0.4, yaw: 180 },
    { id: 'bahn3', part: 'schiene', x: -0.15, y: 0.45, z: 0.4, yaw: 180 },
    { id: 'bahn4', part: 'schiene', x: -0.45, y: 0.4, z: 0.4, yaw: 180 },
    { id: 'bahn5', part: 'schiene', x: -0.75, y: 0.35, z: 0.4, yaw: 180 },
    { id: 'bahn6', part: 'kurve', x: -1.05, y: 0.3, z: 0.4, yaw: 180, params: { richtung: 'rechts' } },
    { id: 'bahn7', part: 'schiene', x: -1.05, y: 0.25, z: 0.1, yaw: 90 },
    { id: 'bahn8', part: 'kurve', x: -1.05, y: 0.2, z: -0.2, yaw: 90, params: { richtung: 'rechts' } },
    { id: 'kommode1', part: 'podest', x: -0.75, y: 0, z: -0.2, yaw: 0, params: { hoehe: 0.2 } },
    { id: 'murmel2', part: 'murmel', x: -0.65, y: 0.2, z: -0.2, yaw: 0 },
    { id: 'murmel1', part: 'murmel', x: 0, y: 0.5, z: -0.55, yaw: 0 },
    { id: 'zulauf', part: 'schiene', x: 0, y: 0.45, z: -0.45, yaw: 270 },
    { id: 'zug', part: 'flaschenzug', x: 0.25, y: 0, z: -0.2, yaw: 0 },
    { id: 'kommode2', part: 'podest', x: 0.75, y: 0, z: -0.2, yaw: 0, params: { hoehe: 0.4 } },
    { id: 'kommode3', part: 'podest', x: 1, y: 0, z: -0.2, yaw: 90, params: { hoehe: 0.4 } },
    { id: 'kommode4', part: 'podest', x: 1, y: 0, z: 0.1, yaw: 90, params: { hoehe: 0.4 } },
    { id: 'kommode5', part: 'podest', x: 1, y: 0, z: 0.4, yaw: 90, params: { hoehe: 0.4 } },
    // The car pushes this marble into the dominoes. Marble and rails also keep the player's car off this spot, where the
    // empty basket coming up would start it (blocks instead of rails would carry a car on top).
    { id: 'murmel3', part: 'murmel', x: 0.65, y: 0.4, z: -0.2, yaw: 0 },
    { id: 'tor1', part: 'bande', x: 0.75, y: 0.4, z: -0.3, yaw: 90 },
    { id: 'tor2', part: 'bande', x: 0.75, y: 0.4, z: -0.1, yaw: 90 },
    { id: 'bogen', part: 'dominokurve', x: 1, y: 0.4, z: -0.2, yaw: 0, params: { richtung: 'rechts' } },
    { id: 'reihe', part: 'dominoreihe', x: 1, y: 0.4, z: 0.1, yaw: 270 },
    { id: 'glocke', part: 'glocke', x: 1, y: 0.4, z: 0.35, yaw: 0 },
  ],
  inventory: [{ part: 'boxhandschuh', count: 1 }, { part: 'rampe', count: 1 }, { part: 'aufziehauto', count: 1 }],
  solution: [
    { part: 'boxhandschuh', x: -0.8, y: 0.2, z: -0.2, yaw: 0 },
    { part: 'rampe', x: -0.35, y: 0.2, z: -0.2, yaw: 180, params: { groesse: 'gross' } },
    { part: 'aufziehauto', x: 0.5, y: 0.05, z: -0.2, yaw: 0 },
  ],
  hints: [
    'Eine Murmel ist leichter als das Auto, zwei sind schwerer. Die zweite liegt schon bereit, nur steht der Korb höher als sie.',
    'Eine Rampe führt auch bergauf, wenn der Schwung reicht. Rollen reicht nicht. Boxen schon.',
    'Das Auto kommt in den unteren Korb und schaut zu den Dominos. Die große Rampe steigt von der Murmel zum oberen Korb, ihr unteres Ende liegt 20 cm hoch. Der Boxhandschuh steht hinter der Murmel, die Zielscheibe zur Bahn.',
  ],
  parParts: 3, timeout: 14,
  camera: { target: [0, 0.25, 0], azimuth: 12, polar: 42, distance: 2.7 },
};
