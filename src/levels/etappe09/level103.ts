import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: whoever switches on the light must not stand in it. The beam passes right above the plate that feeds it: the steel ball is heavy
 * enough for the plate and low enough for the beam. Next door it is the other way round, there somebody has to throw a shadow.
 */
export const level103: LevelDef = {
  n: 103, world: 'labor', title: 'Im eigenen Licht',
  goalText: 'Bring das Grammophon zum Spielen und weck den Blechroboter auf.',
  story: 'Im Park schließt eine Blume abends zu und lässt nur noch die Kleinen hinein. Eine dicke Hummel hat es dreimal versucht.',
  goal: [{ part: 'grammophon', state: 'done' }, { part: 'roboter', state: 'done' }],
  fixed: [
    // The light that is switched on by the ball underneath it, and has to stay on for the belt
    { id: 'rampe1', part: 'rampe', x: -1.05, y: 0, z: 0.35, yaw: 0, params: { groesse: 'klein' } },
    { id: 'platte', part: 'druckplatte', x: -0.55, y: 0, z: 0.35, yaw: 0, params: { channel: 'rot', gewicht: 1 } },
    { id: 'laser1', part: 'laser', x: -0.55, y: 0, z: 0.55, yaw: 90, params: { channel: 'rot', dauer: false } },
    { id: 'spiegel', part: 'spiegel', x: -0.55, y: 0, z: 0.05, yaw: 315 },
    { id: 'zelle1', part: 'fotozelle', x: -0.2, y: 0, z: 0.05, yaw: 0, params: { channel: 'blau', bei: 'licht' } },
    // The switch stands level with the belt: a ball laid out there stays where it is
    { id: 'band', part: 'foerderband', x: 0.15, y: 0.2, z: 0.25, yaw: 0, params: { channel: 'blau', dauer: false } },
    { id: 'murmel', part: 'murmel', x: -0.05, y: 0.3, z: 0.25, yaw: 0 },
    { id: 'podest', part: 'podest', x: 0.55, y: 0, z: 0.25, yaw: 0, params: { hoehe: 0.3 } },
    { id: 'schalter', part: 'schalter', x: 0.55, y: 0.3, z: 0.25, yaw: 0, params: { channel: 'gruen' } },
    { id: 'grammophon', part: 'grammophon', x: 1.0, y: 0, z: 0.3, yaw: 0, params: { channel: 'gruen' } },
    // The light barrier next door
    { id: 'rampe2', part: 'rampe', x: -1.05, y: 0, z: -0.4, yaw: 0, params: { groesse: 'klein' } },
    { id: 'laser2', part: 'laser', x: 0.15, y: 0, z: -0.15, yaw: 90, params: { channel: 'gelb', dauer: true } },
    { id: 'zelle2', part: 'fotozelle', x: 0.15, y: 0, z: -0.6, yaw: 90, params: { channel: 'gelb', bei: 'schatten' } },
    { id: 'roboter', part: 'roboter', x: -0.2, y: 0, z: -0.2, yaw: 0, params: { channel: 'gelb' } },
  ],
  inventory: [{ part: 'stahlkugel', count: 1 }, { part: 'bowlingkugel', count: 1 }],
  solution: [
    { part: 'stahlkugel', x: -1.15, y: 0.1, z: 0.35, yaw: 0 },
    { part: 'bowlingkugel', x: -1.15, y: 0.1, z: -0.4, yaw: 0 },
  ],
  hints: [
    'Vorn schaltet die Druckplatte das Licht ein, und der Strahl geht genau über sie hinweg. Wer dort liegen bleibt, darf ihm nicht im Weg sein.',
    'Hinten ist es umgekehrt: Dort weckt nur ein plötzlicher Schatten den Blechroboter. Eine Stahlkugel rollt unter dem Strahl durch, eine Bowlingkugel nicht.',
    'Leg die Stahlkugel oben auf die vordere Rampe und die Bowlingkugel oben auf die hintere Rampe.',
  ],
  parParts: 2,
  camera: { target: [0, 0.12, 0], azimuth: -10, polar: 48, distance: 2.5 },
  timeout: 12,
};
