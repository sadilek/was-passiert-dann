import type { LevelDef } from '../../sim/types.ts';

/**
 * The big show: a ship sails the whole length of the table through three bridges. The first cyclist opens the first bridge from the
 * far side and launches the ship. In front of the closed third bridge the ship waits on a pressure plate and lowers the second
 * bridge behind its own back; five marbles rush across together, the giant falls on the bell and on the switch that opens
 * the third bridge. Idea: even the one who waits can press the button.
 */
export const level90: LevelDef = {
  n: 90, world: 'dachboden', title: 'Grachtenfahrt',
  goalText: 'Läute die Glocke, mach Licht und weck den Blechroboter.',
  story: 'Auf der Gracht fuhr ein Schiff durch drei Brücken. Vor der letzten musste es warten, und weil es wartete, kamen hinter ihm alle hinüber. Ganz Amsterdam funktioniert so.',
  goal: [{ part: 'glocke', state: 'done' }, { part: 'lampe', state: 'done' }, { part: 'roboter', state: 'done' }],
  fixed: [
    // The ship on its slipway
    { id: 'helling', part: 'foerderband', x: -0.85, y: 0, z: -0.2, yaw: 0, params: { channel: 'rot', dauer: false } },
    { id: 'schiff', part: 'aufziehauto', x: -0.9, y: 0.1, z: -0.2, yaw: 0 },
    // First bridge: one cyclist, from the front to the back
    { id: 'bahn1', part: 'schiene', x: -0.45, y: 0.1, z: 0.15, yaw: 90 },
    { id: 'rad1', part: 'murmel', x: -0.45, y: 0.15, z: 0.25, yaw: 0 },
    { id: 'bruecke1', part: 'klappbruecke', x: -0.45, y: 0.05, z: -0.15, yaw: 90, params: { channel: 'rot', ruhe: 'unten' } },
    // Second bridge: a whole group, from the back to the front
    { id: 'band', part: 'foerderband', x: -0.15, y: 0.05, z: -0.55, yaw: 0, params: { channel: 'blau', dauer: true } },
    { id: 'm1', part: 'murmel', x: 0.05, y: 0.15, z: -0.55, yaw: 0 },
    { id: 'm2', part: 'murmel', x: -0.05, y: 0.15, z: -0.55, yaw: 0 },
    { id: 'm3', part: 'murmel', x: -0.15, y: 0.15, z: -0.55, yaw: 0 },
    { id: 'm4', part: 'murmel', x: -0.25, y: 0.15, z: -0.55, yaw: 0 },
    { id: 'm5', part: 'murmel', x: -0.35, y: 0.15, z: -0.55, yaw: 0 },
    { id: 'kurve', part: 'kurve', x: 0.25, y: 0.1, z: -0.55, yaw: 0, params: { richtung: 'rechts' } },
    { id: 'riese', part: 'dominoriese', x: 0.25, y: 0, z: 0.25, yaw: 270 },
    // Up on a box, out of reach of marbles that fall off the bend and wander across the table
    { id: 'kasten', part: 'podest', x: 0.25, y: 0, z: 0.5, yaw: 0, params: { hoehe: 0.1 } },
    { id: 'glocke', part: 'glocke', x: 0.2, y: 0.1, z: 0.5, yaw: 0 },
    { id: 'schalter', part: 'schalter', x: 0.3, y: 0.1, z: 0.5, yaw: 270, params: { channel: 'gelb' } },
    // Third bridge, the lamp behind it and the robot in the harbour
    { id: 'bruecke3', part: 'klappbruecke', x: 0.7, y: 0.05, z: -0.25, yaw: 270, params: { channel: 'gelb', ruhe: 'unten' } },
    { id: 'lampe', part: 'lampe', x: 0.7, y: 0, z: 0.3, yaw: 0, params: { channel: 'gelb' } },
    { id: 'roboter', part: 'roboter', x: 1.05, y: 0, z: -0.2, yaw: 0, params: { channel: 'blau' } },
  ],
  inventory: [
    { part: 'klappbruecke', count: 1, params: { channel: 'gruen', ruhe: 'oben' } }, { part: 'schiene', count: 2 },
    { part: 'druckplatte', count: 1, params: { channel: 'gruen', gewicht: 0.2 } }, { part: 'schalter', count: 1, params: { channel: 'rot' } },
  ],
  solution: [
    { part: 'klappbruecke', x: 0.25, y: 0.05, z: -0.25, yaw: 270, params: { channel: 'gruen', ruhe: 'oben' } },
    { part: 'schiene', x: 0.25, y: 0, z: 0.05, yaw: 270 },
    { part: 'druckplatte', x: 0.55, y: 0, z: -0.2, yaw: 0, params: { channel: 'gruen', gewicht: 0.2 } },
    { part: 'schalter', x: -0.45, y: 0, z: -0.55, yaw: 90, params: { channel: 'rot' } },
  ],
  hints: [
    'Das Schiff, also der Lieferwagen, fährt erst los, wenn die Murmel links den roten Schalter umgelegt hat, und dafür muss sie über die erste Brücke. Vor der letzten Brücke steht es dann und wartet. Dabei könnte es sich nützlich machen.',
    'Die mittlere Brücke muss oben sein, solange das Schiff kommt, und herunterklappen, sobald es vorbei ist. Eine Schiene an ihrer Stelle würde das Schiff aufhalten.',
    'Der rote Schalter steht hinten an der Tischkante, in der Verlängerung der ersten Brücke. Die Klappbrücke kommt an das Ende der Kurve, auf 5 cm, und eine Schiene schließt vorn an. Die Druckplatte liegt gleich links neben der letzten Brücke, im Weg des Schiffs.',
  ],
  parParts: 4,
  camera: { target: [0, 0.05, 0], azimuth: -15, polar: 48, distance: 2.7 },
  timeout: 18,
};
