import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: the wind sorts. Blown at from the side, the rubber balls leave the straight way and the steel ball does not notice.
 * Trap: the points. They only count, one to the left, one to the right, and do not look at who is coming.
 */
export const level75: LevelDef = {
  n: 75, world: 'werkstatt', title: 'Sauber getrennt',
  goalText: 'Bring die drei Gummibälle in den Korb und schalte die Lampe ein.',
  story: 'Auf dem Markt reinigt ein Müller sein Korn. Er wirft alles in die Luft und wartet auf den Wind. Die Spreu fliegt weg, das Korn bleibt da.',
  goal: [{ part: 'korb', state: 'done' }, { part: 'lampe', state: 'done' }],
  fixed: [
    { id: 'start', part: 'schiene', x: -0.95, y: 0, z: 0.5, yaw: 0 },
    { id: 'bote', part: 'murmel', x: -1.05, y: 0.05, z: 0.5, yaw: 0 },
    { id: 'schalter', part: 'schalter', x: -0.65, y: 0, z: 0.5, yaw: 0, params: { channel: 'blau' } },
    { id: 'oben', part: 'foerderband', x: -0.9, y: 0.15, z: 0.1, yaw: 0, params: { dauer: false, channel: 'blau' } },
    { id: 'ball1', part: 'gummiball', x: -0.75, y: 0.25, z: 0.1, yaw: 0 },
    { id: 'ball2', part: 'gummiball', x: -0.85, y: 0.25, z: 0.1, yaw: 0 },
    { id: 'kugel', part: 'stahlkugel', x: -0.95, y: 0.25, z: 0.1, yaw: 0 },
    { id: 'ball3', part: 'gummiball', x: -1.05, y: 0.25, z: 0.1, yaw: 0 },
    { id: 'deck1', part: 'podest', x: -0.2, y: 0, z: 0.1, yaw: 0, params: { hoehe: 0.2 } },
    { id: 'deck2', part: 'podest', x: 0.1, y: 0, z: 0.1, yaw: 0, params: { hoehe: 0.2 } },
    { id: 'unten1', part: 'foerderband', x: -0.1, y: 0.1, z: -0.1, yaw: 0, params: { dauer: false, channel: 'blau' } },
    { id: 'unten2', part: 'foerderband', x: 0.4, y: 0.1, z: -0.1, yaw: 0, params: { dauer: false, channel: 'blau' } },
    { id: 'zaun1', part: 'bande', x: -0.2, y: 0.2, z: -0.2, yaw: 90 },
    { id: 'zaun2', part: 'bande', x: 0.1, y: 0.2, z: -0.2, yaw: 90 },
    { id: 'zaun3', part: 'bande', x: 0.4, y: 0.2, z: -0.2, yaw: 90 },
    { id: 'korb', part: 'korb', x: 0.8, y: 0, z: -0.1, yaw: 0, params: { anzahl: 3 } },
    { id: 'aus1', part: 'schiene', x: 0.4, y: 0.15, z: 0.1, yaw: 0 },
    { id: 'aus2', part: 'rampe', x: 0.75, y: 0, z: 0.1, yaw: 0, params: { groesse: 'klein' } },
    { id: 'platte', part: 'druckplatte', x: 1.05, y: 0, z: 0.1, yaw: 0, params: { channel: 'rot', gewicht: 1 } },
    { id: 'lampe', part: 'lampe', x: 1.1, y: 0, z: 0.4, yaw: 0, params: { channel: 'rot' } },
  ],
  inventory: [{ part: 'ventilator', count: 1, params: { channel: 'blau' } }, { part: 'schiene', count: 1 }, { part: 'weiche', count: 1 }],
  solution: [
    { part: 'schiene', x: -0.5, y: 0.2, z: 0.1, yaw: 0 },
    { part: 'ventilator', x: -0.05, y: 0, z: 0.4, yaw: 90, params: { channel: 'blau' } },
  ],
  hints: [
    'Die Stahlkugel soll geradeaus weiterrollen, die Gummibälle sollen zur Seite. Die Weiche hilft dabei nicht, sie zählt nur und schaut niemanden an.',
    'Ein Gummiball ist leicht, eine Stahlkugel ist schwer. Es gibt etwas, das nur den Leichten etwas ausmacht.',
    'Die Schiene kommt in die Lücke hinter dem ersten Förderband. Der Ventilator steht neben den Podesten auf dem Tisch und pustet quer über sie hinweg zu den grünen Banden.',
  ],
  parParts: 2, timeout: 18,
  camera: { target: [0, 0.15, 0], azimuth: -18, polar: 46, distance: 2.6 },
};
