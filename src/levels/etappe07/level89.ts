import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: the same ball crosses the same spot twice, first over the bridge as a cyclist, then under it as a ship. On the far side it
 * rolls over a pressure plate; laser and photocell on the same cable keep the current on, and the bridge opens behind its back. The detour
 * around the bridge gives it the time. Trap: the short way back, then it meets the bell's wall or a bridge that is still closed.
 */
export const level89: LevelDef = {
  n: 89, world: 'dachboden', title: 'Drüber und drunter',
  goalText: 'Bring die Glocke zum Läuten.',
  story: 'Morgens fahre ich mit dem Rad über die Brücke, mittags mit dem Boot unter ihr hindurch. Es ist dieselbe Brücke. Von unten sieht sie viel älter aus.',
  goal: [{ part: 'glocke', state: 'done' }],
  fixed: [
    { id: 'rampe', part: 'rampe', x: -0.85, y: 0.15, z: 0, yaw: 0, params: { groesse: 'klein' } },
    { id: 'bahn', part: 'schiene', x: -0.55, y: 0.1, z: 0, yaw: 0 },
    { id: 'kugel', part: 'stahlkugel', x: -0.95, y: 0.25, z: 0, yaw: 0 },
    { id: 'bruecke', part: 'klappbruecke', x: -0.25, y: 0.05, z: 0, yaw: 0, params: { channel: 'rot', ruhe: 'unten' } },
    { id: 'platte', part: 'druckplatte', x: 0.3, y: 0, z: 0, yaw: 0, params: { channel: 'rot', gewicht: 0.2 } },
    { id: 'laser', part: 'laser', x: 0.45, y: 0, z: 0.5, yaw: 0, params: { channel: 'rot', dauer: false } },
    { id: 'zelle', part: 'fotozelle', x: 1.05, y: 0, z: 0.5, yaw: 0, params: { channel: 'rot', bei: 'licht' } },
    // The canal: walls on both sides of the bell, the only way in leads under the bridge
    { id: 'glocke', part: 'glocke', x: -0.2, y: 0, z: 0.45, yaw: 0 },
    { id: 'ufer1', part: 'podest', x: 0, y: 0, z: 0.35, yaw: 90, params: { hoehe: 0.1 } },
    { id: 'ufer2', part: 'podest', x: -0.4, y: 0, z: 0.35, yaw: 90, params: { hoehe: 0.1 } },
  ],
  inventory: [{ part: 'bande', count: 3 }],
  solution: [
    { part: 'bande', x: 0.75, y: 0, z: 0, yaw: 135 },
    { part: 'bande', x: 0.75, y: 0, z: -0.45, yaw: 45 },
    { part: 'bande', x: -0.25, y: 0, z: -0.45, yaw: 135 },
  ],
  hints: [
    'Zur Glocke führt nur eine schmale Gasse, und die geht unter der Brücke hindurch. Die Kugel rollt aber zuerst obendrüber. Sie muss also noch einmal wiederkommen.',
    'Hinter der Brücke rollt die Kugel über die Druckplatte. Von da an hält das Licht den Strom fest, und die Brücke geht hoch. Der Weg außen herum gibt ihr genug Zeit.',
    'Die erste Bande steht rechts am Ende der Bahn und schickt die Kugel nach hinten. Die zweite steht dahinter an der Tischkante und schickt sie nach links. Die dritte steht genau hinter der Brücke und schickt sie nach vorn, unter ihr hindurch.',
  ],
  parParts: 3,
  camera: { target: [0, 0.05, 0], azimuth: 12, polar: 42, distance: 2.5 },
  timeout: 14,
};
