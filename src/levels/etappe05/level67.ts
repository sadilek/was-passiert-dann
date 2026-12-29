import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: at the highest point of a throw a ball stands still for a moment, that is where to grab it. Toaster plus magnet make a lift.
 * Trap: a magnet on the table grabs the ball before it can fly. The funnel over the first rail shows where the ball has to come down and
 * catches it for every place of the magnet that reaches the ball at all; further to the front the post would stand in the funnel.
 * The toaster stands a little to the left of it, else a magnet on the table could reach the ball from above the open rail.
 */
export const level67: LevelDef = {
  n: 67, world: 'sternwarte', title: 'Auf dem Höhepunkt',
  goalText: 'Läute die Glocke.',
  story: 'In der Oper hielt eine Sängerin den höchsten Ton so lange, bis alle klatschten. Meine Stahlkugel schafft es ganz oben nur einen Augenblick. Da müsste schnell jemand zugreifen.',
  goal: [{ part: 'glocke', state: 'done' }],
  fixed: [
    { id: 'startrampe', part: 'rampe', x: -1.05, y: 0, z: 0.4, yaw: 0, params: { groesse: 'klein' } },
    { id: 'startkugel', part: 'murmel', x: -1.15, y: 0.1, z: 0.4, yaw: 0 },
    { id: 'schalter', part: 'schalter', x: -0.6, y: 0, z: 0.4, yaw: 0, params: { channel: 'rot' } },
    { id: 'toaster', part: 'toaster', x: -0.65, y: 0, z: -0.15, yaw: 0, params: { channel: 'rot', wurf: 'hoch' } },
    { id: 'kugel', part: 'stahlkugel', x: -0.65, y: 0.2, z: -0.15, yaw: 0 },
    { id: 'wecker', part: 'wecker', x: -0.15, y: 0, z: 0.4, yaw: 0, params: { channel: 'rot', ausgang: 'blau', sekunden: 5 } },
    { id: 'trichter', part: 'trichter', x: -0.6, y: 0.35, z: -0.35, yaw: 0 },
    { id: 'bahn1', part: 'schiene', x: -0.5, y: 0.2, z: -0.35, yaw: 0 },
    { id: 'bahn2', part: 'schiene', x: -0.2, y: 0.15, z: -0.35, yaw: 0 },
    { id: 'bahn3', part: 'schiene', x: 0.1, y: 0.1, z: -0.35, yaw: 0 },
    { id: 'bahn4', part: 'schiene', x: 0.4, y: 0.05, z: -0.35, yaw: 0 },
    { id: 'glocke', part: 'glocke', x: 0.65, y: 0, z: -0.35, yaw: 0 },
  ],
  inventory: [{ part: 'magnet', count: 1, params: { channel: 'blau', ruhe: 'an' } }, { part: 'podest', count: 1 }],
  solution: [
    { part: 'podest', x: -0.6, y: 0, z: -0.5, yaw: 0, params: { hoehe: 0.3 } },
    { part: 'magnet', x: -0.6, y: 0.3, z: -0.35, yaw: 0, params: { channel: 'blau', ruhe: 'an' } },
  ],
  hints: [
    'Der Toaster wirft die Stahlkugel gerade hoch, und sie fällt wieder auf ihn zurück. Ganz oben steht sie einen Augenblick lang still.',
    'Ein Magnet kann sie dort oben festhalten, bis der Wecker klingelt. Steht er auf dem Tisch, greift er zu früh zu, und sie fliegt gar nicht erst los.',
    'Stell das Podest hinter den Toaster, 30 cm hoch. Darauf kommt der Magnet, sodass er über dem Anfang der Schienen hängt.',
  ],
  parParts: 2,
  camera: { target: [-0.05, 0.3, 0], azimuth: -10, polar: 60, distance: 2.55 },
  timeout: 16,
};
