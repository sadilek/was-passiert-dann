import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: an obstacle on wheels clears itself away, you only have to push it from behind. Three marbles wait in a jam on the
 * sloping rail, leaning on the car, and roll on as soon as it has left.
 * Trap: with the dominoes right behind the car the last one falls into the gateway and blocks it again. A marble in between
 * passes the push on and keeps the stones at a distance.
 */
export const level25: LevelDef = {
  n: 25, world: 'werkstatt', title: 'Falschparker',
  goalText: 'Mach den Murmeln den Weg zur Glocke frei.',
  story: 'Vor meinem Hotel stand ein Lieferwagen in der Einfahrt, dahinter hupten drei Herren. Der Fahrer saß gegenüber beim Frühstück und hat zurückgewunken.',
  goal: [{ part: 'glocke', state: 'done' }],
  fixed: [
    { id: 'anstoss', part: 'stahlkugel', x: 0.9, y: 0.05, z: -0.45, yaw: 0 },
    { id: 'anlauf', part: 'schiene', x: 0.8, y: 0, z: -0.45, yaw: 180 },
    { id: 'strasse', part: 'schiene', x: -0.3, y: 0, z: 0.3, yaw: 0 },
    { id: 'murmel1', part: 'murmel', x: -0.2, y: 0.05, z: 0.3, yaw: 0 },
    { id: 'murmel2', part: 'murmel', x: -0.3, y: 0.05, z: 0.3, yaw: 0 },
    { id: 'murmel3', part: 'murmel', x: -0.4, y: 0.05, z: 0.3, yaw: 0 },
    { id: 'auto', part: 'aufziehauto', x: -0.1, y: 0, z: 0.3, yaw: 270 },
    { id: 'pfosten1', part: 'klotz', x: 0, y: 0, z: 0.2, yaw: 0 }, { id: 'kaktus1', part: 'kaktus', x: 0, y: 0.1, z: 0.2, yaw: 0 },
    { id: 'pfosten2', part: 'klotz', x: 0, y: 0, z: 0.4, yaw: 0 }, { id: 'kaktus2', part: 'kaktus', x: 0, y: 0.1, z: 0.4, yaw: 0 },
    { id: 'glocke', part: 'glocke', x: 0.6, y: 0, z: 0.3, yaw: 0 },
  ],
  inventory: [{ part: 'dominoreihe', count: 1 }, { part: 'dominokurve', count: 1 }, { part: 'murmel', count: 1 }],
  solution: [
    { part: 'dominokurve', x: -0.1, y: 0, z: -0.45, yaw: 180, params: { richtung: 'links' } },
    { part: 'dominoreihe', x: -0.1, y: 0, z: -0.15, yaw: 270 },
    { part: 'murmel', x: -0.1, y: 0, z: 0.1, yaw: 0 },
  ],
  hints: [
    'Das Aufziehauto fährt los, wenn man es von hinten anstößt. Hinten ist die Seite, die von dir weg zeigt.',
    'Stoßen die Dominosteine direkt ans Auto, fällt der letzte in die Durchfahrt. Eine Murmel dazwischen gibt den Stoß weiter und hält Abstand.',
    'Die Dominokurve steht hinten in der Bahn der Stahlkugel, genau hinter dem Auto, und biegt zu ihm ab. Zwischen Dominosteinen und Auto liegt die Murmel, dicht vor dem letzten Stein.',
  ],
  parParts: 2, timeout: 14,
  camera: { target: [0.05, 0.05, 0], azimuth: 335, polar: 50, distance: 1.9 },
};
