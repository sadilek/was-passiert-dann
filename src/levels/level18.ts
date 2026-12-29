import type { LevelDef } from '../sim/types.ts';

/**
 * Idea: the only ball orders its own lift. Rolling over the plate it lights the lamp and starts the toaster, two seconds
 * later it lies on top of it and is thrown up to the second floor. There it crosses the light barrier (above everything the
 * first floor can reach) and ends in the basket. Bait: the funnel catches the throw nicely, but then the height is gone.
 */
export const level18: LevelDef = {
  n: 18, world: 'sternwarte', title: 'Dieselbe Kugel',
  goalText: 'Eine Kugel, drei Aufträge: Licht, Musik, und danach ab in den Korb.',
  story: 'Ich besitze noch eine gute Stahlkugel. Die anderen liegen unter dem Schrank, es werden dort jedes Jahr mehr. Diese hier muss alles allein machen. Ich kenne das.',
  goal: [{ part: 'lampe', state: 'done' }, { part: 'grammophon', state: 'done' }, { part: 'korb', state: 'done' }],
  fixed: [
    { id: 'startband', part: 'foerderband', x: -1.05, y: 0.35, z: -0.05, yaw: 270, params: { channel: 'rot', dauer: true } },
    { id: 'kugel', part: 'stahlkugel', x: -1.05, y: 0.45, z: -0.25, yaw: 0 },
    { id: 'bahn1', part: 'kurve', x: -1.05, y: 0.35, z: 0.35, yaw: 270, params: { richtung: 'links' } },
    { id: 'bahn2', part: 'rampe', x: -0.75, y: 0.25, z: 0.35, yaw: 0, params: { groesse: 'klein' } },
    { id: 'bahn3', part: 'schiene', x: -0.45, y: 0.2, z: 0.35, yaw: 0 },
    { id: 'steg1', part: 'podest', x: -0.15, y: 0, z: 0.35, yaw: 0, params: { hoehe: 0.2 } },
    { id: 'steg2', part: 'podest', x: 0.15, y: 0, z: 0.35, yaw: 0, params: { hoehe: 0.2 } },
    { id: 'lampe', part: 'lampe', x: 0.95, y: 0, z: 0.35, yaw: 0, params: { channel: 'gelb' } },
    // Second floor, back to the left and forward across the light barrier into the basket
    { id: 'oben1', part: 'kurve', x: 0.4, y: 0.35, z: -0.5, yaw: 90, params: { richtung: 'links' } },
    { id: 'oben2', part: 'schiene', x: -0.2, y: 0.2, z: -0.2, yaw: 270 },
    { id: 'laserpodest', part: 'podest', x: 0.15, y: 0, z: -0.3, yaw: 0, params: { hoehe: 0.2 } },
    { id: 'laser', part: 'laser', x: 0.15, y: 0.2, z: -0.3, yaw: 180, params: { channel: 'rot', dauer: true } },
    { id: 'zellenpodest', part: 'podest', x: -0.45, y: 0, z: -0.3, yaw: 90, params: { hoehe: 0.2 } },
    { id: 'zelle', part: 'fotozelle', x: -0.45, y: 0.2, z: -0.3, yaw: 180, params: { channel: 'blau', bei: 'schatten' } },
    { id: 'korb', part: 'korb', x: -0.2, y: 0, z: 0.1, yaw: 0, params: { anzahl: 1 } },
    { id: 'grammophon', part: 'grammophon', x: -0.75, y: 0, z: -0.25, yaw: 0, params: { channel: 'blau' } },
  ],
  inventory: [
    { part: 'druckplatte', count: 1, params: { channel: 'gelb', gewicht: 1 } }, { part: 'toaster', count: 1, params: { channel: 'gelb' } },
    { part: 'foerderband', count: 1, params: { channel: 'gelb', dauer: true } }, { part: 'kurve', count: 1 }, { part: 'schiene', count: 1 },
    { part: 'trichter', count: 1 },
  ],
  solution: [
    { part: 'druckplatte', x: 0, y: 0.2, z: 0.35, yaw: 0, params: { channel: 'gelb', gewicht: 1 } },
    { part: 'toaster', x: 0.4, y: 0, z: 0.35, yaw: 90, params: { channel: 'gelb', wurf: 'vorn' } },
    { part: 'foerderband', x: 0.4, y: 0.3, z: -0.1, yaw: 90, params: { channel: 'gelb', dauer: true } },
    { part: 'schiene', x: 0.1, y: 0.3, z: -0.5, yaw: 180 },
    { part: 'kurve', x: -0.2, y: 0.25, z: -0.5, yaw: 180, params: { richtung: 'links' } },
  ],
  hints: [
    'Unten geht das Licht an, oben spielt die Musik. Die Kugel braucht einen Aufzug, und sie muss ihn selbst rufen.',
    'Der Toaster startet mit demselben Strom wie die Lampe und braucht zwei Sekunden. Das reicht der Kugel, um sich daraufzulegen.',
    'Die Druckplatte auf die beiden Podeste vorn. Der Toaster steht quer an deren Ende und wirft nach hinten. Dort fängt das Förderband auf 30 cm die Kugel und fährt sie zur oberen Kurve. Schiene und Kurve schließen den Weg zum Lichtstrahl.',
  ],
  parParts: 5,
  camera: { target: [0, 0.25, 0], azimuth: 12, polar: 58, distance: 2.6 },
  timeout: 20,
};
