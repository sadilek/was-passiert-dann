import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: what is usually the goal is the trap. The beam on the cell is the leave to switch the lamp on; at the first bell the
 * mirror turns it away for good. Every straight way ends at a bell, so the marble has to be turned away before each of them.
 */
export const level114: LevelDef = {
  n: 114, world: 'sternwarte', title: 'Auf Zehenspitzen',
  goalText: 'Schalte die Lampe ein.',
  story: 'Abends ist es im Dorf so still, dass man beim Nachbarn die Uhr ticken hört. Ich habe auf der Treppe die Schuhe ausgezogen. Dann bin ich gegen die Milchkannen gelaufen.',
  goal: [{ part: 'lampe', state: 'done' }],
  fixed: [
    { id: 'rampe', part: 'rampe', x: -1.05, y: 0, z: -0.35, yaw: 270, params: { groesse: 'gross' } }, { id: 'murmel', part: 'murmel', x: -1.05, y: 0.25, z: -0.55, yaw: 0 },
    { id: 'glocke1', part: 'glocke', x: -1.05, y: 0, z: 0.55, yaw: 0 }, { id: 'glocke2', part: 'glocke', x: 0.15, y: 0, z: 0.2, yaw: 0 }, { id: 'glocke3', part: 'glocke', x: -0.35, y: 0, z: -0.55, yaw: 0 },
    { id: 'schalter', part: 'schalter', x: 0.4, y: 0, z: -0.3, yaw: 0, params: { channel: 'gruen' } },
    // in the straight line from the first turn to the switch: the post of a single Bande threw the marble all the way there
    { id: 'wache', part: 'klotz', x: 0.1, y: 0, z: -0.15, yaw: 0 },
    // the guard: an ear, a mirror and a relay that wants both
    { id: 'ohr', part: 'hoerrohr', x: -0.65, y: 0, z: -0.1, yaw: 0, params: { weite: 1, channel: 'rot' } },
    { id: 'laser', part: 'laser', x: 0.45, y: 0, z: 0.5, yaw: 0, params: { dauer: true, channel: 'rot' } }, { id: 'spiegel', part: 'drehspiegel', x: 0.9, y: 0, z: 0.5, yaw: 135, params: { channel: 'rot' } },
    { id: 'zelle', part: 'fotozelle', x: 0.9, y: 0, z: 0.05, yaw: 90, params: { bei: 'licht', channel: 'gelb' } },
    { id: 'relais', part: 'relais', x: 0.75, y: 0, z: -0.2, yaw: 0, params: { art: 'und', a: 'gelb', b: 'gruen', ausgang: 'blau' } }, { id: 'lampe', part: 'lampe', x: 1.05, y: 0, z: -0.35, yaw: 0, params: { channel: 'blau' } },
  ],
  inventory: [{ part: 'bande', count: 3 }],
  solution: [
    { part: 'bande', x: -1.05, y: 0, z: 0.25, yaw: 45 }, { part: 'bande', x: -0.3, y: 0, z: 0.2, yaw: 135 }, { part: 'bande', x: -0.35, y: 0, z: -0.35, yaw: 135 },
  ],
  hints: [
    'Das Licht auf der Fotozelle ist die Erlaubnis für die Lampe. Schau, was mit dem Drehspiegel passiert, sobald eine Glocke läutet.',
    'Jeder gerade Weg endet an einer Glocke. Die Murmel muss jedes Mal vorher abbiegen.',
    'Eine Bande steht links kurz vor der vorderen Glocke und schickt die Murmel nach rechts. Die zweite lenkt sie vor der nächsten Glocke nach hinten, die dritte schickt sie dort nach rechts zum Kippschalter. Alle drei stehen schräg.',
  ],
  parParts: 3, timeout: 14,
  camera: { target: [-0.05, 0.1, 0], azimuth: 0, polar: 46, distance: 2.4 },
};
