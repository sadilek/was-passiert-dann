import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: what is closed for one is open for the other. The wind-up car is the ship, pushing against the lowered bridge. The cyclist
 * rolls across first and then throws the switch on the far side himself. Trap: turning the curve the wrong way, or letting the
 * cyclist roll straight off the table once he is across.
 */
export const level82: LevelDef = {
  n: 82, world: 'dachboden', title: 'Schiff ahoi',
  goalText: 'Weck den Blechroboter.',
  story: 'Der Schiffer hupte, aber die Brücke blieb unten, bis der letzte Radfahrer hinüber war. Der hat drüben selbst den Hebel umgelegt. Gegrüßt hat keiner von beiden.',
  goal: [{ part: 'roboter', state: 'done' }],
  fixed: [
    // The ship
    { id: 'anstoss', part: 'rampe', x: -1.05, y: 0, z: 0, yaw: 0, params: { groesse: 'klein' } },
    { id: 'lotse', part: 'murmel', x: -1.15, y: 0.1, z: 0, yaw: 0 },
    { id: 'schiff', part: 'aufziehauto', x: -0.75, y: 0, z: 0, yaw: 0 },
    { id: 'roboter', part: 'roboter', x: 0.85, y: 0, z: 0, yaw: 0, params: { channel: 'gelb' } },
    // The cyclist takes his time and crosses the canal
    { id: 'band', part: 'foerderband', x: -0.4, y: 0.05, z: -0.35, yaw: 0, params: { channel: 'blau', dauer: true } },
    { id: 'rad', part: 'stahlkugel', x: -0.6, y: 0.15, z: -0.35, yaw: 0 },
    // Without the curve the ball drops off the belt; this keeps it from rolling on to the robot by itself
    { id: 'haus', part: 'podest', x: 0.25, y: 0, z: -0.4, yaw: 90, params: { hoehe: 0.3 } },
    { id: 'bruecke', part: 'klappbruecke', x: 0, y: 0.05, z: -0.05, yaw: 270, params: { channel: 'rot', ruhe: 'unten' } },
    { id: 'schalter', part: 'schalter', x: 0.5, y: 0, z: 0.4, yaw: 0, params: { channel: 'rot' } },
  ],
  inventory: [{ part: 'kurve', count: 1 }, { part: 'bande', count: 1 }],
  solution: [
    { part: 'kurve', x: 0, y: 0.1, z: -0.35, yaw: 0, params: { richtung: 'rechts' } },
    { part: 'bande', x: 0, y: 0, z: 0.45, yaw: 45 },
  ],
  hints: [
    'Das Schiff kommt nicht weiter, weil die Brücke unten liegt. Hoch geht sie mit dem roten Schalter, und der steht auf der anderen Seite.',
    'Die Stahlkugel muss zuerst um die Ecke und über die Brücke. Drüben rollt sie geradeaus nach vorn, also braucht sie noch jemanden, der sie zum Schalter schickt.',
    'Die Kurve sitzt zwischen dem Förderband und der Brücke, auf 10 cm, und ihr Pfeil zeigt zur Brücke. Die Bande steht vorn, genau in der Verlängerung der Brücke, und schräg, sodass die Kugel zum roten Schalter abprallt.',
  ],
  parParts: 2,
  camera: { target: [0, 0.05, 0], azimuth: -20, polar: 48, distance: 2.5 },
  timeout: 14,
};
