import type { LevelDef } from '../../sim/types.ts';

type Params = LevelDef['fixed'][number]['params'];
const track = (id: string, part: string, x: number, y: number, z: number, yaw: number, params?: Params) => ({ id, part, x, y, z, yaw, params });

/**
 * Idea: whoever goes first sets the points for the next one. The steel ball has to turn right to knock the giant over, but
 * the points stand on left: a marble goes ahead, and at the end of the left track it switches on the belt for the steel ball.
 * Traps: a marble behind the steel ball comes too late; the switch at the end of the wrong track.
 */
export const level26: LevelDef = {
  n: 26, world: 'werkstatt', title: 'Nach Ihnen',
  goalText: 'Bring das Grammophon zum Spielen.',
  story: 'An der Drehtür vom Hotel standen ein großer und ein kleiner Herr und sagten beide: Nach Ihnen. Das dauerte. Gegangen ist dann der Kleine.',
  goal: [{ part: 'grammophon', state: 'done' }],
  fixed: [
    track('bahn1', 'schiene', -1.05, 0.4, 0, 0), track('bahn2', 'schiene', -0.75, 0.35, 0, 0),
    { id: 'stahl', part: 'stahlkugel', x: -1.05, y: 0.45, z: 0, yaw: 0 },
    track('weiche', 'weiche', -0.45, 0.3, 0, 0, { start: 'links' }),
    track('links1', 'kurve', -0.45, 0.25, -0.3, 90, { richtung: 'rechts' }), track('links2', 'rampe', -0.05, 0, -0.3, 0, { groesse: 'gross' }),
    track('rechts1', 'kurve', -0.45, 0.25, 0.3, 270, { richtung: 'links' }), track('band', 'foerderband', -0.05, 0.15, 0.3, 0, { channel: 'gelb', dauer: false }),
    track('rechts2', 'rampe', 0.45, 0, 0.3, 0, { groesse: 'gross' }),
    { id: 'riese', part: 'dominoriese', x: 0.85, y: 0, z: 0.3, yaw: 0 },
    // so that no ball reaches the red switch past the giant
    { id: 'kaktus1', part: 'kaktus', x: 0.9, y: 0, z: 0.15, yaw: 0 }, { id: 'kaktus2', part: 'kaktus', x: 0.9, y: 0, z: 0.45, yaw: 0 },
    // and that the steel ball, thrown back by a slanting switch at the end of the left track, does not reach the giant
    { id: 'planke', part: 'bande', x: 0.7, y: 0, z: 0.15, yaw: 90 },
    { id: 'schalter', part: 'schalter', x: 1.1, y: 0, z: 0.3, yaw: 0, params: { channel: 'rot' } },
    { id: 'grammophon', part: 'grammophon', x: 0.95, y: 0, z: -0.2, yaw: 0, params: { channel: 'rot' } },
  ],
  inventory: [{ part: 'schalter', count: 1, params: { channel: 'gelb' } }, { part: 'murmel', count: 1 }],
  solution: [
    { part: 'murmel', x: -0.7, y: 0.4, z: 0, yaw: 0 },
    { part: 'schalter', x: 0.35, y: 0, z: -0.3, yaw: 0, params: { channel: 'gelb' } },
  ],
  hints: [
    'Die Stahlkugel biegt nach hinten ab, gebraucht wird sie vorn beim Riesendomino. Jede Kugel stellt die Weiche für die nächste um.',
    'Leg eine Murmel vor die Stahlkugel. Am Ende ihres Weges kann sie gleich noch den gelben Schalter umlegen, dann läuft das Band.',
    'Die Murmel liegt auf der zweiten Schiene, ein gutes Stück vor der Stahlkugel. Der Kippschalter steht hinten am Ende der Rampe.',
  ],
  parParts: 2, timeout: 14,
  camera: { target: [0, 0.15, 0], azimuth: 8, polar: 52, distance: 2.2 },
};
