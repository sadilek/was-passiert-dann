import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: points remember that you have been there. The only ball goes left into a dead end, bounces back through the points,
 * rolls down again, and the second time it goes right.
 * Traps: making the dead end longer; closing it with a wooden block, which swallows the speed.
 */
export const level28: LevelDef = {
  n: 28, world: 'werkstatt', title: 'Spitzkehre',
  goalText: 'Schalte die Lampe ein.',
  story: 'Im Zug auf einen hohen Berg hielten wir plötzlich vor einem Prellbock. Endstation, dachte ich und nahm meinen Koffer. Der Schaffner sagte, ich solle mich wieder setzen.',
  goal: [{ part: 'lampe', state: 'done' }],
  fixed: [
    { id: 'kugel', part: 'stahlkugel', x: -1.1, y: 0.4, z: -0.05, yaw: 0 },
    { id: 'band', part: 'foerderband', x: -0.95, y: 0.3, z: -0.05, yaw: 0, params: { dauer: true, channel: 'rot' } },
    { id: 'anlauf', part: 'rampe', x: -0.45, y: 0.15, z: -0.05, yaw: 0, params: { groesse: 'gross' } },
    { id: 'weiche', part: 'weiche', x: -0.05, y: 0.1, z: -0.05, yaw: 0, params: { start: 'links' } },
    { id: 'links', part: 'schiene', x: -0.05, y: 0.05, z: -0.35, yaw: 90 },
    { id: 'rechts', part: 'rampe', x: -0.05, y: 0, z: 0.25, yaw: 270, params: { groesse: 'klein' } },
    { id: 'schalter', part: 'schalter', x: 0.75, y: 0, z: 0.45, yaw: 0, params: { channel: 'gelb' } },
    { id: 'lampe', part: 'lampe', x: 0.95, y: 0, z: 0.05, yaw: 0, params: { channel: 'gelb' } },
  ],
  inventory: [{ part: 'bande', count: 2 }, { part: 'klotz', count: 1 }],
  solution: [
    { part: 'bande', x: -0.05, y: 0.05, z: -0.55, yaw: 90 },
    { part: 'bande', x: -0.05, y: 0, z: 0.5, yaw: 45 },
  ],
  hints: [
    'Die Stahlkugel biegt zuerst nach hinten ab. Dabei stellt sie die Weiche um, davon hat sie selbst aber nichts mehr. Oder doch?',
    'Die Kugel muss ein zweites Mal durch die Weiche. Eine Bande wirft sie zurück, ein Holzklotz schluckt den Schwung.',
    'Eine Bande steht hinten quer am Ende der Schiene. Die andere steht vorn schräg vor dem unteren Ende der Rampe und lenkt die Kugel zum Kippschalter.',
  ],
  parParts: 2, timeout: 14,
  camera: { target: [0, 0.12, 0], azimuth: 18, polar: 50, distance: 2 },
};
