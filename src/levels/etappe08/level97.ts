import type { LevelDef } from '../../sim/types.ts';

/** A crowd on a belt pushes the first marble up a hill that no one could climb alone; behind it waits the ship. */
export const level97: LevelDef = {
  n: 97, world: 'kueche', title: 'Nicht drängeln!',
  goalText: 'Läute die Glocke.',
  story: 'Vor dem Schwimmbad wollten alle zugleich hinein. Der Vorderste hatte gar keine Badehose dabei. Trotzdem war er als Erster im Wasser.',
  goal: [{ part: 'glocke', state: 'done' }],
  fixed: [
    { id: 'band1', part: 'foerderband', x: -0.95, y: 0, z: 0, yaw: 0, params: { channel: 'gruen', dauer: true } },
    { id: 'band2', part: 'foerderband', x: -0.45, y: 0, z: 0, yaw: 0, params: { channel: 'gruen', dauer: true } },
    { id: 'berg', part: 'schiene', x: -0.05, y: 0.1, z: 0, yaw: 180 },
    // The finish: low enough for a marble, too low for the rubber ball. Right at the top, so that it never hides how far the
    // marble gets: 10 cm short with nobody else, 9 with the steel ball, 2 with the bowling ball.
    { id: 'tor', part: 'bande', x: 0.1, y: 0.2, z: 0, yaw: 0 },
    { id: 'erster', part: 'murmel', x: -0.45, y: 0.1, z: 0, yaw: 0 },
    { id: 'stahl1', part: 'stahlkugel', x: -0.55, y: 0.1, z: 0, yaw: 0 },
    { id: 'stahl2', part: 'stahlkugel', x: -0.65, y: 0.1, z: 0, yaw: 0 },
    { id: 'stahl3', part: 'stahlkugel', x: -0.75, y: 0.1, z: 0, yaw: 0 },
    { id: 'auto', part: 'aufziehauto', x: 0.3, y: 0, z: 0, yaw: 0 },
    { id: 'glocke', part: 'glocke', x: 1, y: 0, z: 0, yaw: 0 },
  ],
  inventory: [{ part: 'stahlkugel', count: 1 }, { part: 'bowlingkugel', count: 1 }, { part: 'gummiball', count: 1 }],
  solution: [{ part: 'stahlkugel', x: -0.85, y: 0.1, z: 0, yaw: 0 }, { part: 'bowlingkugel', x: -1, y: 0.1, z: 0, yaw: 0 }],
  hints: [
    'Die Murmel bleibt am Berg stecken, obwohl drei Stahlkugeln hinter ihr drängeln. Es fehlt nicht viel.',
    'Das Förderband schiebt jeden, der darauf liegt. Je mehr Gewicht hinten in der Schlange steht, desto kräftiger wird vorn geschoben.',
    'Die Stahlkugel und die Bowlingkugel stellen sich hinten auf dem Förderband an, gleich hinter der letzten Stahlkugel. Der Gummiball passt nicht unter der Bande durch, er bleibt im Regal.',
  ],
  parParts: 2,
  // Upright windows would look along the queue by themselves, and the bowling ball would hide the marble
  camera: { target: [0, 0.1, 0], azimuth: -28, polar: 56, distance: 2.3, upright: { azimuth: -44, polar: 42 } },
  timeout: 14,
};
