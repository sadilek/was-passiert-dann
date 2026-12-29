import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: the bus moves as long as nobody is on the crossing. The giant domino rides the belt and always falls into the lane a moment before
 * the wind-up car gets there. With the plate in the lane the car makes the belt wait, and afterwards the bus moves on by itself.
 */
export const level102: LevelDef = {
  n: 102, world: 'labor', title: 'Zebrastreifen',
  goalText: 'Weck den Blechroboter auf.',
  story: 'Vor meinem Hotel ist ein Zebrastreifen. Solange jemand darübergeht, wartet sogar der Bus. Ich bin viermal gegangen, nur um es zu sehen.',
  goal: [{ part: 'roboter', state: 'done' }],
  fixed: [
    // Rubber: the only ball too light for the plate. A steel ball rolled on behind the curve and could stop the bus there, without the car
    { id: 'startrampe', part: 'rampe', x: -1, y: 0, z: -0.1, yaw: 270, params: { groesse: 'klein' } },
    { id: 'startkugel', part: 'gummiball', x: -1, y: 0.1, z: -0.2, yaw: 0 },
    { id: 'kurve', part: 'dominokurve', x: -1, y: 0, z: 0.2, yaw: 270, params: { richtung: 'links' } },
    // Only the last stone is missing: a whole row in the box would let the falling bus wake the robot without any car
    { id: 'stein1', part: 'domino', x: -0.8, y: 0, z: 0.2, yaw: 0 },
    { id: 'stein2', part: 'domino', x: -0.75, y: 0, z: 0.2, yaw: 0 },
    { id: 'stein3', part: 'domino', x: -0.7, y: 0, z: 0.2, yaw: 0 },
    { id: 'stein4', part: 'domino', x: -0.65, y: 0, z: 0.2, yaw: 0 },
    { id: 'auto', part: 'aufziehauto', x: -0.4, y: 0, z: 0.2, yaw: 0 },
    // The bus
    { id: 'band', part: 'foerderband', x: 0.45, y: 0, z: -0.35, yaw: 270, params: { channel: 'gelb', dauer: false } },
    { id: 'riese', part: 'dominoriese', x: 0.45, y: 0.1, z: -0.55, yaw: 90 },
    // Stands where the plate could otherwise lie beside the row and be pressed by falling stones instead of the car
    { id: 'relais', part: 'relais', x: -0.55, y: 0, z: 0.35, yaw: 0, params: { a: 'rot', b: 'blau', ausgang: 'gelb', art: 'nicht' } },
    { id: 'roboter', part: 'roboter', x: 1, y: 0, z: 0.2, yaw: 0, params: { channel: 'gruen' } },
  ],
  inventory: [{ part: 'druckplatte', count: 1, params: { channel: 'rot', gewicht: 0.2 } }, { part: 'domino', count: 1 }],
  solution: [
    { part: 'druckplatte', x: -0.15, y: 0, z: 0.2, yaw: 0, params: { channel: 'rot', gewicht: 0.2 } },
    { part: 'domino', x: -0.6, y: 0, z: 0.2, yaw: 0 },
  ],
  hints: [
    'Der Riesendomino ist der Bus. Sein Förderband hat Strom, solange die rote Druckplatte leer ist. Fährt jemand darüber, macht das Relais die Schranke zu, und der Bus wartet.',
    'Der Bus ist immer einen Augenblick vor dem Auto da und fällt ihm in den Weg. Er muss früh genug warten. Liegt er erst einmal in der Fahrspur, ist es zu spät.',
    'Stell den Dominostein links in die Lücke zwischen dem letzten Domino und dem Aufziehauto. Leg die Druckplatte in die Fahrspur, gleich vor das Auto.',
  ],
  parParts: 2,
  camera: { target: [0, 0.12, 0], azimuth: -5, polar: 50, distance: 2.5 },
  timeout: 14,
};
