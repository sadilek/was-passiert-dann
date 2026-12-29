import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: whenever the light ball is to climb, something heavy has to come down for it: on the bellows, in the basket of
 * the pulley, on the seesaw.
 * Trap: the bellows at the ramp instead of under the end of the rail, where nothing falls on them; the seesaw turned round,
 * which throws the ball back.
 * The high belt with the bowling ball stands at the back on the right: on the left the slip with the story would lie on it.
 */
export const level40: LevelDef = {
  n: 40, world: 'dachboden', title: 'Obenauf',
  goalText: 'Bring den Gummiball in den Korb auf dem hohen Podest.',
  story: 'Im Leuchtturm zieht ein Gewicht am Seil den Wärter nach oben. Damit einer hinaufkommt, muss etwas anderes herunter. Der Wärter sagt, das sei fast überall so.',
  goal: [{ part: 'korb', state: 'done' }],
  fixed: [
    // First lift: the bellows blow the rubber ball up the ramps, just fast enough to get over the edge.
    { id: 'kugel1', part: 'stahlkugel', x: 1.1, y: 0.25, z: 0.4, yaw: 0 },
    { id: 'bahn1', part: 'schiene', x: 1.1, y: 0.2, z: 0.3, yaw: 90 },
    { id: 'gummiball', part: 'gummiball', x: 0.85, y: 0, z: 0, yaw: 0 },
    { id: 'rampe', part: 'rampe', x: 0.3, y: 0.1, z: 0, yaw: 0, params: { groesse: 'klein' } },
    { id: 'stufe', part: 'podest', x: 0, y: 0, z: 0, yaw: 0, params: { hoehe: 0.2 } },
    // Second lift: the pulley. The first ball, on its way out, starts the belt and the clock.
    { id: 'schalter', part: 'schalter', x: 1.1, y: 0, z: -0.35, yaw: 90, params: { channel: 'rot' } },
    { id: 'band1', part: 'foerderband', x: -0.6, y: 0.35, z: 0.5, yaw: 0, params: { dauer: false, channel: 'rot' } },
    { id: 'kugel2', part: 'stahlkugel', x: -0.75, y: 0.45, z: 0.5, yaw: 0 },
    { id: 'zug', part: 'flaschenzug', x: -0.25, y: 0, z: 0.25, yaw: 90 },
    { id: 'wand', part: 'podest', x: -0.45, y: 0, z: 0, yaw: 90, params: { hoehe: 0.4 } },
    { id: 'schrank1', part: 'podest', x: -0.25, y: 0, z: -0.25, yaw: 90, params: { hoehe: 0.4 } },
    // Third lift: the seesaw, when the clock has run down. Cabinets and cushion keep the ball in the spoon.
    { id: 'schrank2', part: 'podest', x: -0.5, y: 0, z: -0.5, yaw: 0, params: { hoehe: 0.4 } },
    { id: 'bande', part: 'bande', x: -0.25, y: 0.35, z: -0.6, yaw: 90 },
    { id: 'wecker', part: 'wecker', x: 0.75, y: 0, z: -0.45, yaw: 0, params: { sekunden: 5, channel: 'rot', ausgang: 'blau' } },
    { id: 'band2', part: 'foerderband', x: 0.65, y: 0.7, z: -0.5, yaw: 180, params: { dauer: false, channel: 'blau' } },
    { id: 'kugel3', part: 'bowlingkugel', x: 0.8, y: 0.8, z: -0.5, yaw: 0 },
    { id: 'hoch', part: 'podest', x: 0, y: 0, z: -0.5, yaw: 0, params: { hoehe: 0.3 } },
    { id: 'schrank3', part: 'podest', x: -0.8, y: 0, z: -0.5, yaw: 0, params: { hoehe: 0.4 } },
    { id: 'korb', part: 'korb', x: -0.9, y: 0.4, z: -0.5, yaw: 0, params: { anzahl: 1 } },
  ],
  inventory: [{ part: 'blasebalg', count: 1 }, { part: 'rampe', count: 1, params: { groesse: 'klein' } }, { part: 'wippe', count: 1 }],
  solution: [
    { part: 'blasebalg', x: 1.05, y: 0, z: 0, yaw: 180 },
    { part: 'rampe', x: 0.6, y: 0, z: 0, yaw: 0, params: { groesse: 'klein' } },
    { part: 'wippe', x: 0, y: 0.3, z: -0.5, yaw: 180 },
  ],
  hints: [
    'Der Gummiball kommt in drei Stufen nach oben. Jedes Mal fällt dafür etwas Schweres herunter.',
    'Am Anfang braucht er einen kräftigen Wind und eine Rampe. Am Ende fällt die Bowlingkugel vom Band, und wer da gerade auf einer Wippe sitzt, der fliegt.',
    'Der Blasebalg steht am Ende der Kugelbahn und zeigt auf den Gummiball, die Rampe kommt unten an die andere Rampe. Die Wippe steht hinten mitten auf dem freien Podest, mit dem Löffel zum Korb.',
  ],
  parParts: 3, timeout: 20,
  camera: { target: [0, 0.3, 0], azimuth: 6, polar: 55, distance: 2.7 },
};
