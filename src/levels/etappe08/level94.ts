import type { LevelDef } from '../../sim/types.ts';

/**
 * Three doormats, three clocks, one ball. The felt stops the ball and rings, the door sends it where the door looks. Idea:
 * every door has to face the next mat, not the visitor.
 */
export const level94: LevelDef = {
  n: 94, world: 'kueche', title: 'Sternsinger',
  goalText: 'Weck den Blechroboter.',
  story: 'Im Januar ziehen hier drei Könige von Tür zu Tür. An jedem Haus klingeln sie, und jedes Haus schickt sie weiter zum nächsten. Gesungen haben sie nur beim ersten.',
  goal: [{ part: 'roboter', state: 'done' }],
  fixed: [
    { id: 'rampe', part: 'rampe', x: -0.5, y: 0, z: -0.4, yaw: 180, params: { groesse: 'klein' } },
    { id: 'kugel', part: 'stahlkugel', x: -0.4, y: 0.1, z: -0.4, yaw: 0 },
    { id: 'matte1', part: 'druckplatte', x: -1.0, y: 0, z: -0.4, yaw: 0, params: { channel: 'rot', gewicht: 1 } },
    { id: 'topf1', part: 'kaktus', x: -1.15, y: 0, z: -0.55, yaw: 0 },
    { id: 'topf2', part: 'kaktus', x: -1.15, y: 0, z: -0.25, yaw: 0 },
    { id: 'topf3', part: 'kaktus', x: -0.85, y: 0, z: -0.55, yaw: 0 },
    { id: 'topf4', part: 'kaktus', x: -0.85, y: 0, z: -0.25, yaw: 0 },
    { id: 'matte2', part: 'druckplatte', x: -1.0, y: 0, z: 0.4, yaw: 0, params: { channel: 'blau', gewicht: 1 } },
    { id: 'topf5', part: 'kaktus', x: -1.15, y: 0, z: 0.25, yaw: 0 },
    { id: 'topf6', part: 'kaktus', x: -1.15, y: 0, z: 0.55, yaw: 0 },
    { id: 'topf7', part: 'kaktus', x: -0.85, y: 0, z: 0.25, yaw: 0 },
    { id: 'topf8', part: 'kaktus', x: -0.85, y: 0, z: 0.55, yaw: 0 },
    { id: 'matte3', part: 'druckplatte', x: -0.2, y: 0, z: 0.4, yaw: 0, params: { channel: 'gelb', gewicht: 1 } },
    { id: 'topf9', part: 'kaktus', x: -0.35, y: 0, z: 0.25, yaw: 0 },
    { id: 'topf10', part: 'kaktus', x: -0.35, y: 0, z: 0.55, yaw: 0 },
    { id: 'topf11', part: 'kaktus', x: -0.05, y: 0, z: 0.25, yaw: 0 },
    { id: 'topf12', part: 'kaktus', x: -0.05, y: 0, z: 0.55, yaw: 0 },
    { id: 'krippe', part: 'druckplatte', x: -0.2, y: 0, z: -0.25, yaw: 0, params: { channel: 'gruen', gewicht: 1 } },
    // Nobody comes to the crib across the open table: a ball that bounced off a clock used to roll there on its own
    { id: 'zaun', part: 'bande', x: -0.45, y: 0, z: -0.15, yaw: 0 },
    { id: 'sockel', part: 'podest', x: -0.2, y: 0, z: -0.5, yaw: 90, params: { hoehe: 0.2 } },
    { id: 'roboter', part: 'roboter', x: -0.2, y: 0.2, z: -0.45, yaw: 0, params: { channel: 'gruen' } },
  ],
  inventory: [
    { part: 'kuckucksuhr', count: 1, params: { channel: 'rot', sekunden: 3 } }, { part: 'kuckucksuhr', count: 1, params: { channel: 'blau', sekunden: 3 } },
    { part: 'kuckucksuhr', count: 1, params: { channel: 'gelb', sekunden: 3 } },
  ],
  solution: [
    { part: 'kuckucksuhr', x: -1.0, y: 0, z: -0.55, yaw: 270, params: { channel: 'rot', sekunden: 3 } },
    { part: 'kuckucksuhr', x: -1.15, y: 0, z: 0.4, yaw: 0, params: { channel: 'blau', sekunden: 3 } },
    { part: 'kuckucksuhr', x: -0.2, y: 0, z: 0.55, yaw: 90, params: { channel: 'gelb', sekunden: 3 } },
  ],
  hints: [
    'Die Stahlkugel bleibt auf jeder Druckplatte liegen und klingelt damit bei der Uhr in derselben Farbe. Dann wartet sie, bis jemand sie weiterschickt.',
    'Der Kuckuck schiebt sie dorthin, wohin seine Tür zeigt. Schaut die Tür dem Besuch entgegen, geht er wieder nach Hause.',
    'Jede Uhr steht direkt an ihrer Druckplatte, genau zwischen zwei Kakteen. Die Tür der roten zeigt zur blauen Platte, die Tür der blauen zur gelben und die Tür der gelben zum Blechroboter.',
  ],
  parParts: 3,
  camera: { target: [-0.6, 0.08, 0], azimuth: -20, polar: 50, distance: 2.4 },
  timeout: 24,
};
