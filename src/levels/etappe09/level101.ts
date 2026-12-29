import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: the barrier opens only while both are there. Every ball needs a plate of its own; two plates in the same track light one lamp only,
 * because the first plate catches the ball.
 */
export const level101: LevelDef = {
  n: 101, world: 'labor', title: 'Zu zweit',
  goalText: 'Schalte die Lampe ein.',
  story: 'Im Theater gab es heute einen Preis, aber nur für zwei Stücke zusammen. Wer mit einem kam, bekam einen Händedruck.',
  goal: [{ part: 'lampe', state: 'on' }],
  fixed: [
    { id: 'rampe1', part: 'rampe', x: -0.95, y: 0, z: -0.35, yaw: 0, params: { groesse: 'klein' } },
    { id: 'kugel1', part: 'stahlkugel', x: -1.05, y: 0.1, z: -0.35, yaw: 0 },
    { id: 'rampe2', part: 'rampe', x: 0.95, y: 0, z: 0.4, yaw: 180, params: { groesse: 'klein' } },
    { id: 'kugel2', part: 'stahlkugel', x: 1.05, y: 0.1, z: 0.4, yaw: 0 },
    { id: 'relais', part: 'relais', x: -0.25, y: 0, z: 0, yaw: 0, params: { a: 'rot', b: 'blau', ausgang: 'gelb', art: 'und' } },
    // Runs only as long as both of them stay
    { id: 'band', part: 'foerderband', x: 0.25, y: 0, z: 0, yaw: 0, params: { channel: 'gelb', dauer: false } },
    { id: 'murmel', part: 'murmel', x: 0.05, y: 0.1, z: 0, yaw: 0 },
    { id: 'schalter', part: 'schalter', x: 0.7, y: 0, z: 0, yaw: 0, params: { channel: 'gruen' } },
    { id: 'lampe', part: 'lampe', x: 1.0, y: 0, z: 0, yaw: 0, params: { channel: 'gruen' } },
  ],
  inventory: [
    { part: 'druckplatte', count: 1, params: { channel: 'rot', gewicht: 1 } },
    { part: 'druckplatte', count: 1, params: { channel: 'blau', gewicht: 1 } },
  ],
  solution: [
    { part: 'druckplatte', x: 0.1, y: 0, z: -0.35, yaw: 0, params: { channel: 'rot', gewicht: 1 } },
    { part: 'druckplatte', x: -0.1, y: 0, z: 0.4, yaw: 0, params: { channel: 'blau', gewicht: 1 } },
  ],
  hints: [
    'Das kleine Relais hat vorn zwei Lämpchen, ein rotes und ein blaues. Seine Schranke geht erst auf, wenn beide leuchten.',
    'Eine Druckplatte leuchtet, solange eine Kugel darauf liegt. Es rollen zwei Kugeln, und es gibt zwei Platten.',
    'Leg eine Platte in die Bahn der hinteren Kugel und die andere in die Bahn der vorderen Kugel, jeweils ein Stück hinter die Rampe.',
  ],
  parParts: 2,
  camera: { target: [0, 0.1, 0], azimuth: -8, polar: 48, distance: 2.4 },
  timeout: 10,
};
