import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: whoever never gets off becomes a clock. With its exit blocked the paternoster carries the steel ball round and round, and
 * twice a round its shadow falls on the same cell. That is enough pushes for a mirror that needs three.
 * Traps: a rail at the exit, then the ball passes the light once and is gone; the marble, light goes right through it.
 */
export const level116: LevelDef = {
  n: 116, world: 'sternwarte', title: 'Mitternachtssonne',
  goalText: 'Schalte die Lampe ein.',
  story: 'Im Sommer geht die Sonne hier wochenlang nicht unter. Sie fährt nur im Kreis herum, sagt der Wirt. Er stellt danach die Uhr.',
  goal: [{ part: 'lampe', state: 'done' }],
  fixed: [
    { id: 'rampe', part: 'rampe', x: -0.95, y: 0, z: 0.1, yaw: 0, params: { groesse: 'klein' } },
    { id: 'aufzug', part: 'paternoster', x: -0.45, y: 0, z: 0.1, yaw: 0, params: { dauer: true, channel: 'blau' } },
    // the light barrier through the shaft
    { id: 'licht1', part: 'laser', x: -0.45, y: 0, z: 0.5, yaw: 90, params: { dauer: true, channel: 'gruen' } }, { id: 'schatten', part: 'fotozelle', x: -0.45, y: 0, z: -0.45, yaw: 90, params: { bei: 'schatten', channel: 'rot' } },
    // the mirror needs three pushes: front, dark, dark, back; it stands out of reach of the balls
    { id: 'sockel1', part: 'podest', x: 0.2, y: 0, z: 0.1, yaw: 0, params: { hoehe: 0.1 } }, { id: 'licht2', part: 'laser', x: 0.2, y: 0.1, z: 0.1, yaw: 0, params: { dauer: true, channel: 'gruen' } },
    { id: 'sockel2', part: 'podest', x: 0.65, y: 0, z: 0.1, yaw: 0, params: { hoehe: 0.1 } }, { id: 'spiegel', part: 'drehspiegel', x: 0.65, y: 0.1, z: 0.1, yaw: 225, params: { channel: 'rot' } },
    { id: 'sockel3', part: 'podest', x: 0.65, y: 0, z: -0.45, yaw: 0, params: { hoehe: 0.1 } }, { id: 'sonne', part: 'fotozelle', x: 0.65, y: 0.1, z: -0.45, yaw: 90, params: { bei: 'licht', channel: 'gelb' } },
    { id: 'lampe', part: 'lampe', x: 1, y: 0, z: -0.35, yaw: 0, params: { channel: 'gelb' } },
  ],
  inventory: [{ part: 'murmel', count: 1 }, { part: 'stahlkugel', count: 1 }, { part: 'bande', count: 1 }, { part: 'schiene', count: 1 }],
  solution: [{ part: 'stahlkugel', x: -1.05, y: 0.1, z: 0.1, yaw: 0 }, { part: 'bande', x: -0.3, y: 0.5, z: 0.1, yaw: 0 }],
  hints: [
    'Der Drehspiegel braucht drei Anstöße, bis sein Licht hinten bei der Fotozelle ankommt. Jeder Schatten im linken Strahl ist einer.',
    'Im Paternoster fährt eine Kugel mitten durch den Strahl. Kann sie oben nicht aussteigen, dreht sie noch eine Runde.',
    'Leg die Stahlkugel oben auf die Rampe, denn durch Glas geht das Licht hindurch. Die Bande hängt quer vor dem oberen Ausgang des Paternosters, fünfzig Zentimeter hoch.',
  ],
  parParts: 2, timeout: 16,
  // upright from the front left, where the balls start: from the right the lift stood in front of them
  camera: { target: [0, 0.15, 0], azimuth: 12, polar: 52, distance: 2.4, upright: { azimuth: -35, polar: 50 } },
};
