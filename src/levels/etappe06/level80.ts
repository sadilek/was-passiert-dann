import type { LevelDef } from '../../sim/types.ts';

/**
 * The big show: one marble, three rounds. The marble remembers nothing, the points do: the first round leads round the
 * back, the second round the front, the third out to the bell.
 * Gaps: the first points, the points run backwards where both rounds meet, the second lift halfway up.
 */
export const level80: LevelDef = {
  n: 80, world: 'werkstatt', title: 'Der Zahlenweg',
  goalText: 'Schalte das Grammophon und die Lampe ein und läute die Glocke ganz oben.',
  story: 'Auf dem Schulhof sind Zahlen auf den Boden gemalt. Die Kinder zählen mit den Füßen. Der Kopf darf dabei an etwas anderes denken.',
  goal: [{ part: 'grammophon', state: 'done' }, { part: 'lampe', state: 'done' }, { part: 'glocke', state: 'done' }],
  fixed: [
    { id: 'aufzug', part: 'paternoster', x: -0.15, y: 0, z: 0, yaw: 0 },
    { id: 'anlauf', part: 'rampe', x: -0.7, y: 0, z: 0, yaw: 0, params: { groesse: 'klein' } },
    { id: 'murmel', part: 'murmel', x: -0.8, y: 0.1, z: 0, yaw: 0 },
    // back round
    { id: 'weiche2', part: 'weiche', x: 0.1, y: 0.4, z: -0.3, yaw: 90, params: { start: 'links' } },
    { id: 'hangh', part: 'rampe', x: -0.3, y: 0.15, z: -0.3, yaw: 180, params: { groesse: 'gross' } },
    { id: 'buehneh', part: 'podest', x: -0.7, y: 0, z: -0.3, yaw: 0, params: { hoehe: 0.1 } },
    { id: 'platteh', part: 'druckplatte', x: -0.7, y: 0.1, z: -0.3, yaw: 0, params: { channel: 'rot', gewicht: 0.2 } },
    { id: 'bogenh', part: 'kurve', x: -1.0, y: 0.05, z: -0.3, yaw: 180, params: { richtung: 'links' } },
    { id: 'grammophon', part: 'grammophon', x: 0.9, y: 0, z: 0.3, yaw: 0, params: { channel: 'rot' } },
    // front round
    { id: 'bogen1', part: 'kurve', x: 0.1, y: 0.4, z: 0.3, yaw: 270, params: { richtung: 'rechts' } },
    { id: 'hangv', part: 'rampe', x: -0.3, y: 0.15, z: 0.3, yaw: 180, params: { groesse: 'gross' } },
    { id: 'buehnev', part: 'podest', x: -0.7, y: 0, z: 0.3, yaw: 0, params: { hoehe: 0.1 } },
    { id: 'plattev', part: 'druckplatte', x: -0.7, y: 0.1, z: 0.3, yaw: 0, params: { channel: 'blau', gewicht: 0.2 } },
    { id: 'bogenv', part: 'kurve', x: -1.0, y: 0.05, z: 0.3, yaw: 180, params: { richtung: 'rechts' } },
    { id: 'lampe', part: 'lampe', x: 0.5, y: 0, z: 0.5, yaw: 0, params: { channel: 'blau' } },
    // way out
    { id: 'turm1', part: 'podest', x: 0.4, y: 0, z: -0.3, yaw: 0, params: { hoehe: 0.4 } },
    { id: 'turm2', part: 'podest', x: 0.7, y: 0, z: -0.3, yaw: 0, params: { hoehe: 0.4 } },
    { id: 'turm3', part: 'podest', x: 0.7, y: 0.4, z: -0.3, yaw: 0, params: { hoehe: 0.4 } },
    { id: 'glocke', part: 'glocke', x: 0.75, y: 0.8, z: -0.3, yaw: 0 },
  ],
  inventory: [{ part: 'weiche', count: 2, params: { start: 'links' } }, { part: 'paternoster', count: 1 }, { part: 'kurve', count: 1, params: { richtung: 'links' } }],
  solution: [
    { part: 'weiche', x: 0.1, y: 0.45, z: 0, yaw: 0, params: { start: 'links' } },
    { part: 'weiche', x: -1.0, y: 0.05, z: 0, yaw: 180, params: { start: 'links' } },
    { part: 'paternoster', x: 0.45, y: 0.4, z: -0.3, yaw: 0 },
  ],
  hints: [
    'Eine einzige Murmel erledigt alles, in drei Runden. Jede Runde führt woanders entlang.',
    'Die Murmel merkt sich nichts, aber jede Weiche legt sich hinter ihr um. Und wo zwei Wege wieder zusammenkommen, hilft eine Weiche, die verkehrt herum liegt.',
    'Eine Weiche kommt oben an den Ausgang des Paternosters. Die andere kommt unten hinter die Murmel, zwischen die beiden Kurven, und ihr einzelnes Ende zeigt zum Paternoster. Den zweiten Paternoster stellst du auf das Podest vor dem Turm mit der Glocke.',
  ],
  parParts: 3, timeout: 40,
  camera: { target: [0, 0.3, 0], azimuth: -12, polar: 46, distance: 2.8 },
};
