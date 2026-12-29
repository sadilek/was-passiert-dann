import type { LevelDef } from '../../sim/types.ts';

/**
 * Rally: a ball between two ramps that face each other swings to and fro for a long time, and every time it crosses the light, the belt
 * twitches on. The bowling ball creeps to the edge and drops on the plate. Trap: a steel ball swings just as well, but it is too low
 * to throw a shadow. The plate wants three kilograms, so none of the loose balls can do the job directly. Two lights stand
 * one behind the other, and each moves its own half of the way: a ball that some obstacle holds in the light keeps one belt running for
 * good, but the bowling ball then stops on the other one. The first light crosses the foot of the ramp, where only a ball that still has
 * some swing left gets through: bouncing off an obstacle once or twice is not enough for the first half.
 */
export const level66: LevelDef = {
  n: 66, world: 'sternwarte', title: 'Ballwechsel',
  goalText: 'Bring das Grammophon zum Spielen.',
  story: 'Beim Tennis geht der Ball so lange hin und her, bis jemand keine Lust mehr hat. Der Ball hat immer Lust.',
  goal: [{ part: 'grammophon', state: 'done' }],
  fixed: [
    { id: 'rampe', part: 'rampe', x: -0.7, y: 0, z: 0.3, yaw: 0, params: { groesse: 'gross' } },
    { id: 'laser1', part: 'laser', x: -0.5, y: 0, z: 0.55, yaw: 90, params: { channel: 'rot', dauer: true } },
    { id: 'zelle1', part: 'fotozelle', x: -0.5, y: 0, z: 0, yaw: 90, params: { channel: 'gelb', bei: 'schatten' } },
    { id: 'laser2', part: 'laser', x: -0.35, y: 0, z: 0.55, yaw: 90, params: { channel: 'rot', dauer: true } },
    { id: 'zelle2', part: 'fotozelle', x: -0.35, y: 0, z: 0, yaw: 90, params: { channel: 'gruen', bei: 'schatten' } },
    { id: 'band1', part: 'foerderband', x: -0.35, y: 0.1, z: -0.35, yaw: 0, params: { channel: 'gelb', dauer: false } },
    { id: 'band2', part: 'foerderband', x: 0.15, y: 0.1, z: -0.35, yaw: 0, params: { channel: 'gelb', dauer: false } },
    { id: 'band3', part: 'foerderband', x: 0.5, y: 0, z: -0.35, yaw: 0, params: { channel: 'gruen', dauer: false } },
    { id: 'bowlingkugel', part: 'bowlingkugel', x: -0.1, y: 0.2, z: -0.35, yaw: 0 },
    { id: 'platte', part: 'druckplatte', x: 0.9, y: 0, z: -0.35, yaw: 0, params: { channel: 'blau', gewicht: 3 } },
    { id: 'grammophon', part: 'grammophon', x: 0.9, y: 0, z: 0.4, yaw: 0, params: { channel: 'blau' } },
  ],
  inventory: [{ part: 'rampe', count: 1, params: { groesse: 'gross' } }, { part: 'gummiball', count: 1 }, { part: 'stahlkugel', count: 1 }],
  solution: [
    { part: 'rampe', x: 0, y: 0, z: 0.3, yaw: 180, params: { groesse: 'gross' } },
    { part: 'gummiball', x: -0.9, y: 0.25, z: 0.3, yaw: 0 },
  ],
  hints: [
    'Rollt etwas durch das Licht, ruckt das Förderband ein kleines Stück weiter. Einmal reicht lange nicht. Wie kommt derselbe Ball immer wieder vorbei?',
    'Was eine Rampe hinunterrollt, läuft auf der nächsten wieder hinauf und kommt zurück. Die Stahlkugel ist allerdings so niedrig, dass sie unter dem Licht durchrollt.',
    'Stell die zweite Rampe rechts vom Licht auf, genau gegenüber der ersten, das flache Ende zum Licht. Der Gummiball kommt oben auf die linke Rampe.',
  ],
  parParts: 2,
  camera: { target: [0, 0.12, 0], azimuth: 14, polar: 50, distance: 2.6 },
  timeout: 20,
};
