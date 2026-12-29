import type { LevelDef, Placement } from '../sim/types.ts';

/**
 * Idea: a delay is a tool. The red circuit starts the belt, the toaster needs two seconds, the marble longer. The blue
 * switch must therefore fall later, and a detour of dominoes is time.
 * Trap: the toaster on red, or the blue switch right behind the row: it pops before breakfast arrives. And a belt that
 * runs back towards the wall.
 */
export const level10: LevelDef = {
  n: 10, world: 'kueche', title: 'Frühstück ist fertig',
  goalText: 'Bring die Murmel über das Podest in den Korb.',
  story: 'Mein Toaster wirft das Brot bis zur Anrichte. Andere geben so etwas in Reparatur. Ich habe den Tisch verschoben.',
  goal: [{ part: 'korb', state: 'done' }],
  fixed: [
    { id: 'kugel', part: 'stahlkugel', x: 1.05, y: 0.15, z: 0, yaw: 0 },
    { id: 'bahn1', part: 'schiene', x: 1.05, y: 0.1, z: 0.1, yaw: 270 },
    { id: 'bahn2', part: 'kurve', x: 1.05, y: 0.05, z: 0.4, yaw: 270, params: { richtung: 'rechts' } },
    { id: 'bahn3', part: 'schiene', x: 0.75, y: 0, z: 0.4, yaw: 180 },
    { id: 'riese', part: 'dominoriese', x: 0.45, y: 0, z: 0.4, yaw: 0 },
    { id: 'reiheA', part: 'dominoreihe', x: 0.1, y: 0, z: 0.35, yaw: 180 },
    { id: 'schalterrot', part: 'schalter', x: -0.1, y: 0, z: 0.35, yaw: 180, params: { channel: 'rot' } },
    { id: 'reiheB1', part: 'dominoreihe', x: 0.1, y: 0, z: 0.45, yaw: 180 },
    { id: 'reiheB2', part: 'dominoreihe', x: -0.2, y: 0, z: 0.45, yaw: 180 },
    { id: 'reiheB3', part: 'dominoreihe', x: -0.5, y: 0, z: 0.45, yaw: 180 },
    { id: 'band1', part: 'foerderband', x: -0.95, y: 0.15, z: -0.35, yaw: 0, params: { channel: 'rot', dauer: false } },
    { id: 'band2', part: 'foerderband', x: -0.45, y: 0.15, z: -0.35, yaw: 0, params: { channel: 'rot', dauer: false } },
    // Side guards. They also keep the blue switch off the belt, where the marble itself would throw it, just in time.
    ...[-0.6, -0.3].flatMap((x, i): Placement[] => [
      { id: `fuehrung${2 * i + 1}`, part: 'bande', x, y: 0.2, z: -0.45, yaw: 90 },
      { id: `fuehrung${2 * i + 2}`, part: 'bande', x, y: 0.2, z: -0.25, yaw: 90 },
    ]),
    { id: 'murmel', part: 'murmel', x: -0.9, y: 0.25, z: -0.35, yaw: 0 },
    { id: 'kommode', part: 'podest', x: 0.2, y: 0, z: -0.35, yaw: 90, params: { hoehe: 0.3 } },
    { id: 'korb', part: 'korb', x: 0.95, y: 0, z: -0.35, yaw: 0, params: { anzahl: 1 } },
  ],
  inventory: [
    { part: 'dominokurve', count: 1 }, { part: 'dominoreihe', count: 1 }, { part: 'schalter', count: 1, params: { channel: 'blau' } },
    { part: 'toaster', count: 1 }, { part: 'foerderband', count: 1, params: { dauer: true, channel: 'gelb' } },
  ],
  solution: [
    { part: 'dominokurve', x: -0.8, y: 0, z: 0.45, yaw: 180, params: { richtung: 'rechts' } },
    { part: 'dominoreihe', x: -0.8, y: 0, z: 0.15, yaw: 90 },
    { part: 'schalter', x: -0.8, y: 0, z: -0.05, yaw: 90, params: { channel: 'blau' } },
    { part: 'toaster', x: -0.05, y: 0, z: -0.35, yaw: 0, params: { channel: 'blau', wurf: 'vorn' } },
    { part: 'foerderband', x: 0.55, y: 0.1, z: -0.35, yaw: 0, params: { dauer: true, channel: 'gelb' } },
  ],
  hints: [
    'Der Toaster wirft genau zwei Sekunden nach seinem Signal, ob etwas auf ihm liegt oder nicht. Schau zuerst, wie lange die Murmel braucht.',
    'Rot ist zu früh, und Blau gleich hinter der Reihe auch. Jeder Dominostein mehr kostet ein wenig Zeit. Das Förderband hinter dem Podest muss vom Toaster weg laufen.',
    'Der Toaster steht am Ende des Bandes, auf Blau und „nach vorn“. Links verlängern erst die Kurve, dann die Reihe nach hinten den Weg, danach kommt der blaue Schalter. Das Förderband steht rechts vom Podest, 10 cm hoch.',
  ],
  parParts: 5, timeout: 16,
  camera: { target: [0, 0.15, 0], azimuth: -10, polar: 55, distance: 2.6 },
};
