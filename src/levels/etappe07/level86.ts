import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: ridden from behind, the lowered bridge is a trapdoor. The first marble gets across and throws the switch, the flap goes up,
 * and the ones that follow drop into the basket underneath. Trap: an ordinary rail, then all three get across.
 * The switch is fixed: placed on the belt it would let the last marble light the lamp and the others fall without any bridge.
 */
export const level86: LevelDef = {
  n: 86, world: 'dachboden', title: 'Mir nach!',
  goalText: 'Mach die Lampe an und fang zwei Kugeln im Korb.',
  story: 'Eine Entenmutter lief über das Brett zum Hausboot, die Küken hinterher. Drüben stieß sie gegen das Brett. Die Küken fanden das Wasser auch viel besser.',
  goal: [{ part: 'lampe', state: 'done' }, { part: 'korb', state: 'done' }],
  fixed: [
    { id: 'band1', part: 'foerderband', x: -0.85, y: 0.35, z: 0, yaw: 0, params: { channel: 'blau', dauer: true } },
    { id: 'band2', part: 'foerderband', x: -0.35, y: 0.35, z: 0, yaw: 0, params: { channel: 'blau', dauer: true } },
    { id: 'm1', part: 'murmel', x: -0.35, y: 0.45, z: 0, yaw: 0 },
    { id: 'm2', part: 'murmel', x: -0.7, y: 0.45, z: 0, yaw: 0 },
    { id: 'm3', part: 'murmel', x: -1.05, y: 0.45, z: 0, yaw: 0 },
    { id: 'korb', part: 'korb', x: 0.35, y: 0, z: 0, yaw: 0, params: { anzahl: 2 } },
    { id: 'kai', part: 'podest', x: 0.65, y: 0, z: 0, yaw: 0, params: { hoehe: 0.4 } },
    { id: 'schalter', part: 'schalter', x: 0.7, y: 0.4, z: 0, yaw: 0, params: { channel: 'rot' } },
    { id: 'lampe', part: 'lampe', x: 0.9, y: 0, z: 0.35, yaw: 0, params: { channel: 'rot' } },
  ],
  inventory: [
    { part: 'klappbruecke', count: 1, params: { channel: 'rot', ruhe: 'unten' } },
    { part: 'rampe', count: 1, params: { groesse: 'klein' } }, { part: 'schiene', count: 1 },
  ],
  solution: [
    { part: 'rampe', x: 0.05, y: 0.35, z: 0, yaw: 0, params: { groesse: 'klein' } },
    { part: 'klappbruecke', x: 0.35, y: 0.35, z: 0, yaw: 180, params: { channel: 'rot', ruhe: 'unten' } },
  ],
  hints: [
    'Eine Murmel soll hinüber zum roten Schalter, die beiden anderen sollen in den Korb darunter. Die Schiene schafft immer nur eines von beiden.',
    'Sobald der rote Schalter umgelegt ist, klappt die Klappbrücke hoch. Wer sie dann von hinten erreicht, findet statt der Klappe ein Loch.',
    'An das Förderband kommt die kleine Rampe, auf 35 cm. Die Klappbrücke schließt daran an, auch auf 35 cm und mit dem Scharnier zum Podest hin.',
  ],
  parParts: 2,
  camera: { target: [0, 0.2, 0], azimuth: -20, polar: 46, distance: 2.5 },
  timeout: 14,
};
