import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: two who walk hand in hand count as one. The points send every other ball to the other side; if the first two wait for
 * each other at a raised bridge, they slip through the same door, and the second steel ball gets the side it needs.
 * Trap: a rail in the gap. Then the points sort properly, the glass marble goes to the giant, and he does not even notice.
 */
export const level112: LevelDef = {
  n: 112, world: 'sternwarte', title: 'Arm in Arm',
  goalText: 'Bring zwei Kugeln in den Korb und die Glocke zum Läuten.',
  story: 'Am Nordkap zählt ein Drehkreuz die Besucher. Ein altes Ehepaar ging Arm in Arm hindurch. Gezählt wurde einer. Die beiden fanden das vollkommen richtig.',
  goal: [{ part: 'korb', state: 'done' }, { part: 'glocke', state: 'done' }],
  fixed: [
    { id: 'band1', part: 'foerderband', x: -0.5, y: 0.25, z: -0.15, yaw: 0, params: { dauer: true, channel: 'blau' } }, { id: 'band2', part: 'foerderband', x: -1, y: 0.25, z: -0.15, yaw: 0, params: { dauer: true, channel: 'blau' } },
    { id: 'bahn', part: 'schiene', x: -0.1, y: 0.3, z: -0.15, yaw: 0 },
    { id: 'stahl1', part: 'stahlkugel', x: -0.1, y: 0.35, z: -0.15, yaw: 0 }, { id: 'glas', part: 'murmel', x: -0.35, y: 0.35, z: -0.15, yaw: 0 }, { id: 'stahl2', part: 'stahlkugel', x: -1.15, y: 0.35, z: -0.15, yaw: 0 },
    // who lowers the bridge
    { id: 'anlauf', part: 'schiene', x: -1.05, y: 0, z: -0.5, yaw: 0 }, { id: 'murmel', part: 'murmel', x: -1.15, y: 0.05, z: -0.5, yaw: 0 },
    { id: 'reihe', part: 'dominoreihe', x: -0.55, y: 0, z: -0.5, yaw: 0 }, { id: 'schalter', part: 'schalter', x: -0.3, y: 0, z: -0.5, yaw: 0, params: { channel: 'rot' } },
    // left: the basket
    { id: 'korb', part: 'korb', x: 0.5, y: 0, z: -0.45, yaw: 0, params: { anzahl: 2 } },
    // right: down to the giant
    { id: 'kurve', part: 'kurve', x: 0.5, y: 0.15, z: 0.15, yaw: 270, params: { richtung: 'rechts' } }, { id: 'rampe', part: 'rampe', x: 0.2, y: 0.05, z: 0.15, yaw: 180, params: { groesse: 'klein' } },
    { id: 'schiene', part: 'schiene', x: -0.1, y: 0, z: 0.15, yaw: 180 }, { id: 'riese', part: 'dominoriese', x: -0.4, y: 0, z: 0.15, yaw: 0 }, { id: 'glocke', part: 'glocke', x: -0.65, y: 0, z: 0.15, yaw: 0 },
  ],
  inventory: [
    { part: 'klappbruecke', count: 1, params: { channel: 'rot', ruhe: 'oben' } }, { part: 'weiche', count: 1 }, { part: 'schiene', count: 1 },
  ],
  solution: [
    { part: 'klappbruecke', x: 0.2, y: 0.25, z: -0.15, yaw: 0, params: { channel: 'rot', ruhe: 'oben' } },
    { part: 'weiche', x: 0.5, y: 0.2, z: -0.15, yaw: 0, params: { start: 'links' } },
  ],
  hints: [
    'Die Weiche schickt die Kugeln abwechselnd nach links und nach rechts. Schau, welche von ihnen schwer genug für den Riesendomino ist.',
    'Zwei Kugeln, die ganz dicht hintereinander kommen, zählen für die Weiche wie eine. Dafür muss die erste auf die zweite warten.',
    'Die Klappbrücke kommt gleich hinter die Schiene, dort warten die ersten beiden Kugeln aufeinander. Dahinter hängt die Weiche. Sie schickt die ersten nach links in den Korb.',
  ],
  parParts: 2, timeout: 14,
  camera: { target: [-0.1, 0.1, 0], azimuth: 10, polar: 50, distance: 2.4 },
};
