import type { LevelDef } from '../../sim/types.ts';

/**
 * Finale. Idea: the turntable of a main station. Two lines, two tracks, on each track two blocks of ice one behind the other. The first
 * trip clears a track, the second one gets through. Every ball that comes loose sends the light on, almost a full round.
 * Gaps: the start position of the mirror; the second laser shines past the hub and has to be connected, because for half a
 * round the mirror turns its back on the first one; and the way from the two outer balls to their switches. Trap:
 * beginning with the second laser leaves the front track in ice. That laser is out of the player's hands on purpose, it could melt the
 * outer ice directly.
 */
export const level60: LevelDef = {
  n: 60, world: 'labor', title: 'Lichterstadt',
  goalText: 'Bring alle Glühlampen zum Leuchten.',
  story: 'Der erste Zug räumt nur den Schnee weg, erst der zweite kommt durch. Ist die Drehscheibe einmal herum, leuchtet die ganze Stadt. Ich schlafe jetzt mit Sonnenbrille.',
  goal: [{ part: 'lampe1', state: 'done' }, { part: 'lampe2', state: 'done' }, { part: 'lampe3', state: 'done' }],
  fixed: [
    { id: 'laser1', part: 'laser', x: -1.1, y: 0, z: 0, yaw: 0, params: { channel: 'rot', dauer: true } },
    { id: 'laser2', part: 'laser', x: 0.85, y: 0, z: -0.45, yaw: 270, params: { channel: 'rot', dauer: true } },
    // Back track: ball 1 knocks at the mirror, ball 2 lights two lamps
    { id: 'eis1', part: 'eisblock', x: 0, y: 0, z: -0.2, yaw: 0 },
    { id: 'schiene1', part: 'schiene', x: 0, y: 0, z: -0.4, yaw: 270 },
    { id: 'kugel1', part: 'stahlkugel', x: 0, y: 0.05, z: -0.5, yaw: 0 },
    { id: 'eis2', part: 'eisblock', x: 0, y: 0, z: -0.6, yaw: 0 },
    { id: 'rampe2', part: 'rampe', x: -0.2, y: 0, z: -0.6, yaw: 0, params: { groesse: 'klein' } },
    { id: 'kugel2', part: 'stahlkugel', x: -0.3, y: 0.1, z: -0.6, yaw: 0 },
    { id: 'schalter2', part: 'schalter', x: 0.55, y: 0, z: -0.35, yaw: 270, params: { channel: 'gelb' } },
    { id: 'lampe2', part: 'lampe', x: 1.05, y: 0, z: -0.15, yaw: 0, params: { channel: 'gelb' } },
    { id: 'lampe3', part: 'lampe', x: 0.6, y: 0, z: 0.35, yaw: 0, params: { channel: 'gelb' } },
    // Front track, turned by half a round: ball 3 knocks, ball 4 lights the first lamp and sends the light back
    { id: 'eis3', part: 'eisblock', x: 0, y: 0, z: 0.2, yaw: 0 },
    { id: 'schiene3', part: 'schiene', x: 0, y: 0, z: 0.4, yaw: 90 },
    { id: 'kugel3', part: 'stahlkugel', x: 0, y: 0.05, z: 0.5, yaw: 0 },
    { id: 'eis4', part: 'eisblock', x: 0, y: 0, z: 0.6, yaw: 0 },
    { id: 'rampe4', part: 'rampe', x: 0.2, y: 0, z: 0.6, yaw: 180, params: { groesse: 'klein' } },
    { id: 'kugel4', part: 'stahlkugel', x: 0.3, y: 0.1, z: 0.6, yaw: 0 },
    { id: 'schalter4', part: 'schalter', x: -0.55, y: 0, z: 0.35, yaw: 90, params: { channel: 'blau' } },
    { id: 'lampe1', part: 'lampe', x: -0.9, y: 0, z: 0.4, yaw: 0, params: { channel: 'blau' } },
  ],
  inventory: [
    { part: 'drehspiegel', count: 1, params: { channel: 'blau' } }, { part: 'spiegel', count: 1 }, { part: 'dominokurve', count: 2, params: { richtung: 'rechts' } },
  ],
  solution: [
    { part: 'drehspiegel', x: 0, y: 0, z: 0, yaw: 135, params: { channel: 'blau' } },
    { part: 'spiegel', x: 0.85, y: 0, z: 0, yaw: 135 },
    { part: 'dominokurve', x: 0.55, y: 0, z: -0.6, yaw: 0, params: { richtung: 'rechts' } },
    { part: 'dominokurve', x: -0.55, y: 0, z: 0.6, yaw: 180, params: { richtung: 'rechts' } },
  ],
  hints: [
    'Auf jeder Strecke liegen zwei Eisblöcke hintereinander. Die erste Fahrt räumt den vorderen weg, erst die zweite kommt bis zum hinteren. Der Drehspiegel muss also fast ganz herum.',
    'Nach zwei Drehungen zeigt der Drehspiegel dem ersten Laser den Rücken, und der zweite leuchtet noch an ihm vorbei. Die dritte Drehung kommt vom vorderen Schalter, er hängt am selben blauen Kabel wie der Drehspiegel. Die Stahlkugeln kommen aber allein nicht um die Ecke zu ihren Schaltern.',
    'Der Drehspiegel steht mitten auf dem Tisch zwischen den Eisblöcken und leuchtet vor dem Start nach hinten. Der Spiegel steht dort, wo sich die beiden Strahlen am Anfang kreuzen, und schickt das Licht des zweiten Lasers genau zur Mitte. Die Dominokurven stehen hinten rechts und vorn links in der Bahn der Stahlkugeln, die letzten Steine zeigen zum Schalter.',
  ],
  parParts: 4,
  camera: { target: [0, 0.1, 0], azimuth: 0, polar: 44, distance: 2.5 },
  timeout: 30,
};
