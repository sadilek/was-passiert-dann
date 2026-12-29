import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: the first one has to be remembered. Both balls only pass by, one early, one late. A plate forgets at once, a switch does not:
 * the switch belongs where the early ball comes, the plate where the late one does.
 */
export const level104: LevelDef = {
  n: 104, world: 'labor', title: 'Kurzes Gedächtnis',
  goalText: 'Weck den Blechroboter auf.',
  story: 'In der Pension frühstückt ein Herr um sieben und eine Dame um neun. Sie wollen einander seit Jahren kennenlernen. Ich habe dem Herrn geraten, einen Zettel dazulassen.',
  goal: [{ part: 'roboter', state: 'done' }],
  fixed: [
    // The early one
    { id: 'rampe1', part: 'rampe', x: 0.45, y: 0.1, z: 0.4, yaw: 0, params: { groesse: 'gross' } },
    { id: 'kugel1', part: 'stahlkugel', x: 0.25, y: 0.35, z: 0.4, yaw: 0 },
    { id: 'podest1', part: 'podest', x: 0.8, y: 0, z: 0.4, yaw: 90, params: { hoehe: 0.1 } },
    // The late one, once there and back
    { id: 'schiene1', part: 'schiene', x: 0.35, y: 0.55, z: 0, yaw: 180 },
    { id: 'kugel2', part: 'stahlkugel', x: 0.4, y: 0.6, z: 0, yaw: 0 },
    { id: 'schiene2', part: 'schiene', x: 0.05, y: 0.5, z: 0, yaw: 180 },
    { id: 'kurve1', part: 'kurve', x: -0.25, y: 0.45, z: 0, yaw: 180, params: { richtung: 'rechts' } },
    { id: 'kurve2', part: 'kurve', x: -0.25, y: 0.4, z: -0.3, yaw: 90, params: { richtung: 'rechts' } },
    { id: 'schiene3', part: 'schiene', x: 0.05, y: 0.35, z: -0.3, yaw: 0 },
    { id: 'rampe2', part: 'rampe', x: 0.45, y: 0.1, z: -0.3, yaw: 0, params: { groesse: 'gross' } },
    { id: 'podest2', part: 'podest', x: 0.8, y: 0, z: -0.3, yaw: 90, params: { hoehe: 0.1 } },
    { id: 'relais', part: 'relais', x: -0.45, y: 0, z: 0.35, yaw: 180, params: { a: 'rot', b: 'blau', ausgang: 'gelb', art: 'und' } },
    { id: 'wecker', part: 'wecker', x: -0.75, y: 0, z: 0.35, yaw: 0, params: { channel: 'gelb', sekunden: 2, ausgang: 'gruen' } },
    { id: 'roboter', part: 'roboter', x: -1.0, y: 0, z: 0.3, yaw: 0, params: { channel: 'gruen' } },
  ],
  inventory: [
    { part: 'schalter', count: 1, params: { channel: 'rot' } },
    { part: 'druckplatte', count: 1, params: { channel: 'blau', gewicht: 1 } },
  ],
  solution: [
    { part: 'schalter', x: 0.8, y: 0.1, z: 0.4, yaw: 0, params: { channel: 'rot' } },
    { part: 'druckplatte', x: 0.8, y: 0.1, z: -0.3, yaw: 0, params: { channel: 'blau', gewicht: 1 } },
  ],
  hints: [
    'Die Schranke geht erst auf, wenn beide Lämpchen gleichzeitig leuchten. Schau, welche Kugel zuerst ankommt.',
    'Eine Druckplatte vergisst sofort, dass jemand da war. Ein Kippschalter bleibt an. Wer muss sich etwas merken, der Erste oder der Zweite?',
    'Stell den Kippschalter auf das vordere Podest, die Zielscheibe zur Rampe. Leg die Druckplatte auf das hintere Podest.',
  ],
  parParts: 2,
  camera: { target: [0, 0.12, 0], azimuth: 8, polar: 54, distance: 2.5 },
  timeout: 12,
};
