import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: melting ice is a lift that goes down, one floor every three seconds. The road has a gap, and the ball only gets its push
 * after seven seconds: what stands too high now will be just right by then.
 * Traps: a block as high as the road, it has melted when the ball comes; a tower that is too high is still a wall.
 */
export const level117: LevelDef = {
  n: 117, world: 'sternwarte', title: 'Der Gletscher',
  goalText: 'Lass die Rakete steigen.',
  story: 'Unterwegs kam ich an einem Gletscher vorbei, der jedes Jahr ein Stück kleiner wird. Die Bank mit der Aussicht steht schon da, wo sie in zehn Jahren richtig ist. Heute sieht man von ihr aus nur Eis.',
  goal: [{ part: 'rakete', state: 'done' }],
  fixed: [
    { id: 'strasse1', part: 'podest', x: -0.75, y: 0, z: 0, yaw: 0, params: { hoehe: 0.1 } }, { id: 'strasse0', part: 'podest', x: -1.05, y: 0, z: 0, yaw: 0, params: { hoehe: 0.1 } }, { id: 'uhr', part: 'kuckucksuhr', x: -0.7, y: 0.1, z: 0, yaw: 0, params: { sekunden: 6, channel: 'gelb' } },
    // The ball lies right at the edge, so that no block of ice fits on it: that one tipped over into the gap, out of reach of the beam.
    { id: 'kugel', part: 'stahlkugel', x: -0.55, y: 0.1, z: 0, yaw: 0 }, { id: 'strasse2', part: 'podest', x: -0.05, y: 0, z: 0, yaw: 0, params: { hoehe: 0.1 } },
    // The beam runs diagonally: two blocks side by side also fill the gap, and a straight beam would slip through between them.
    // Hence the narrow ends of the road, too: the beam passes beside them.
    { id: 'ende1', part: 'klotz', x: -0.55, y: 0, z: 0, yaw: 0 }, { id: 'ende2', part: 'klotz', x: -0.25, y: 0, z: 0, yaw: 0 },
    { id: 'laser', part: 'laser', x: -0.9, y: 0, z: 0.5, yaw: 45, params: { dauer: true, channel: 'gruen' } },
    { id: 'schiene', part: 'schiene', x: -1.05, y: 0, z: -0.45, yaw: 0 }, { id: 'murmel', part: 'murmel', x: -1.05, y: 0.05, z: -0.45, yaw: 0 }, { id: 'schalter', part: 'schalter', x: -0.8, y: 0, z: -0.45, yaw: 0, params: { channel: 'gelb' } },
    { id: 'streichholz', part: 'streichholz', x: 0.35, y: 0, z: 0, yaw: 0 }, { id: 'schnur', part: 'zuendschnur', x: 0.6, y: 0, z: 0, yaw: 0 }, { id: 'rakete', part: 'rakete', x: 0.85, y: 0, z: 0, yaw: 0 },
  ],
  inventory: [{ part: 'eisblock', count: 5 }],
  solution: [{ part: 'eisblock', x: -0.4, y: 0, z: 0, yaw: 0 }, { part: 'eisblock', x: -0.4, y: 0.1, z: 0, yaw: 0 }, { part: 'eisblock', x: -0.4, y: 0.2, z: 0, yaw: 0 }],
  hints: [
    'Das Licht frisst immer nur den untersten Eisblock, und was darüber steht, rutscht nach. Für jeden Block braucht es drei Sekunden.',
    'Der Kuckuck kommt erst nach sechs Sekunden heraus. Was jetzt genau in die Lücke passt, ist dann längst weg.',
    'Stell drei Eisblöcke übereinander in die Mitte der Lücke, genau in den Strahl. Zwei schmelzen vorher weg, und der dritte wird zur Brücke.',
  ],
  parParts: 3, timeout: 18,
  // upright from the front left: from the short end on the right the gap was tiny, from the left end the clock hides it
  camera: { target: [0, 0.15, 0], azimuth: 10, polar: 54, distance: 2.4, upright: { azimuth: -35, polar: 48 } },
};
