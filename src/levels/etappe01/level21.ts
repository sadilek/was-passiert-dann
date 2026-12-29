import type { LevelDef } from '../../sim/types.ts';

type Params = LevelDef['fixed'][number]['params'];
const track = (id: string, part: string, x: number, y: number, z: number, yaw: number, params?: Params) => ({ id, part, x, y, z, yaw, params });

/**
 * Idea: one part that sends every ball somewhere else. Two marbles ride along the ridge and come down one after the other; the points
 * send the first into one sea and the second into the other.
 * Trap: the curve fits the same gap just as well, then both marbles end up in the same basket. And the points in the place
 * of the curve throw one marble off the table.
 */
export const level21: LevelDef = {
  n: 21, world: 'werkstatt', title: 'Wasserscheide',
  goalText: 'Bring in jeden Korb eine Murmel.',
  story: 'Oben in den Bergen, wo das Wasser der Elbe herkommt, muss sich jeder Tropfen entscheiden. Einer fließt in die Nordsee, sein Nachbar ins Schwarze Meer. Streit gibt es deswegen nie.',
  goal: [{ part: 'korbLinks', state: 'done' }, { part: 'korbRechts', state: 'done' }],
  fixed: [
    { id: 'murmel1', part: 'murmel', x: -0.5, y: 0.45, z: -0.5, yaw: 0 },
    { id: 'murmel2', part: 'murmel', x: -0.9, y: 0.45, z: -0.5, yaw: 0 },
    track('band1', 'foerderband', -0.9, 0.35, -0.5, 0, { dauer: true, channel: 'gelb' }), track('band2', 'foerderband', -0.4, 0.35, -0.5, 0, { dauer: true, channel: 'gelb' }),
    track('bahn1', 'kurve', 0, 0.4, -0.5, 0, { richtung: 'rechts' }), track('bahn2', 'schiene', 0, 0.35, -0.2, 270),
    // the left arm is complete, the right one lacks its curve
    track('links1', 'schiene', -0.3, 0.25, 0.1, 180), track('links2', 'schiene', -0.6, 0.2, 0.1, 180), track('links3', 'kurve', -0.9, 0.15, 0.1, 180, { richtung: 'links' }),
    track('rechts1', 'schiene', 0.3, 0.25, 0.1, 0),
    track('rechts2', 'schiene', 0.6, 0.2, 0.1, 0),
    { id: 'korbLinks', part: 'korb', x: -0.9, y: 0, z: 0.45, yaw: 0, params: { anzahl: 1 } },
    { id: 'korbRechts', part: 'korb', x: 0.9, y: 0, z: 0.45, yaw: 0, params: { anzahl: 1 } },
  ],
  inventory: [{ part: 'weiche', count: 1 }, { part: 'kurve', count: 1 }],
  solution: [
    { part: 'weiche', x: 0, y: 0.3, z: 0.1, yaw: 270, params: { start: 'links' } },
    { part: 'kurve', x: 0.9, y: 0.15, z: 0.1, yaw: 0, params: { richtung: 'rechts' } },
  ],
  hints: [
    'Die Murmeln kommen nacheinander. Du brauchst ein Teil, das nicht jede an denselben Ort schickt.',
    'Die Weiche gehört dorthin, wo sich der Weg teilt. Die Kurve wird am anderen Ende gebraucht.',
    'Setz die Weiche mitten unter das Ende der oberen Bahn. Die Kurve kommt an das Ende der rechten Schienen und biegt zum rechten Korb ab.',
  ],
  parParts: 2, timeout: 10,
  camera: { target: [0, 0.22, 0], azimuth: 0, polar: 56, distance: 2.3 },
};
