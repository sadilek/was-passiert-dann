import type { LevelDef } from '../sim/types.ts';

/**
 * Idea: current is what holds the ball. The signal has to switch the magnet off, but only after the belts have carried the
 * marble into the spoon. The start ball can only throw one switch: on blue the ball falls onto an empty seesaw, on red the
 * magnet never lets go. The alarm clock turns red into blue, five seconds later (two are too few).
 */
export const level11: LevelDef = {
  n: 11, world: 'kueche', title: 'Loslassen',
  goalText: 'Bring die Glasmurmel in den Korb.',
  story: 'Der Magnet hält die Kugel, solange Strom fließt. Das nennt man Treue. Heute brauche ich jemanden, der im richtigen Moment loslässt.',
  goal: [{ part: 'korb', state: 'done' }],
  fixed: [
    { id: 'startkugel', part: 'stahlkugel', x: -0.7, y: 0.3, z: -0.5, yaw: 0 },
    { id: 'bahn1', part: 'schiene', x: -0.8, y: 0.25, z: -0.5, yaw: 180 },
    { id: 'bahn2', part: 'kurve', x: -1.1, y: 0.2, z: -0.5, yaw: 180, params: { richtung: 'links' } },
    { id: 'bahn3', part: 'schiene', x: -1.1, y: 0.15, z: -0.2, yaw: 270 },
    { id: 'bahn4', part: 'schiene', x: -1.1, y: 0.1, z: 0.1, yaw: 270 },
    { id: 'bahn5', part: 'kurve', x: -1.1, y: 0.05, z: 0.4, yaw: 270, params: { richtung: 'links' } },
    { id: 'bahn6', part: 'schiene', x: -0.8, y: 0, z: 0.4, yaw: 0 },
    { id: 'sockel', part: 'podest', x: -0.2, y: 0, z: -0.4, yaw: 0, params: { hoehe: 0.2 } },
    { id: 'magnet', part: 'magnet', x: -0.2, y: 0.2, z: -0.15, yaw: 0, params: { channel: 'blau', ruhe: 'an' } },
    { id: 'stahlkugel', part: 'stahlkugel', x: -0.2, y: 0.55, z: -0.15, yaw: 0 },
    // The upper belt drops the marble onto the lower one, which ends just above the spoon
    { id: 'band1', part: 'foerderband', x: 0.6, y: 0.2, z: 0.35, yaw: 180, params: { channel: 'rot', dauer: false } },
    { id: 'band2', part: 'foerderband', x: 0.3, y: 0.1, z: 0.2, yaw: 90, params: { channel: 'rot', dauer: false } },
    { id: 'murmel', part: 'murmel', x: 0.8, y: 0.3, z: 0.35, yaw: 0 },
    { id: 'korb', part: 'korb', x: 0.85, y: 0, z: -0.15, yaw: 0, params: { anzahl: 1 } },
  ],
  inventory: [
    { part: 'schalter', count: 1 }, { part: 'wecker', count: 1, params: { channel: 'rot', ausgang: 'blau' }, preset: { sekunden: 2 } }, { part: 'wippe', count: 1 },
  ],
  solution: [
    { part: 'schalter', x: -0.2, y: 0, z: 0.4, yaw: 0, params: { channel: 'rot' } },
    { part: 'wecker', x: -0.5, y: 0, z: 0.15, yaw: 0, params: { channel: 'rot', ausgang: 'blau', sekunden: 5 } },
    { part: 'wippe', x: 0.05, y: 0, z: -0.15, yaw: 0 },
  ],
  hints: [
    'Durch den Magneten fließt schon Strom. Ein Signal schaltet ihn nicht ein, sondern aus.',
    'Rot bewegt die Bänder, Blau lässt die Stahlkugel fallen. Blau muss lange nach Rot kommen, und nur der Wecker macht aus dem einen das andere.',
    'Die Wippe kommt unter den Magneten, das hohe Ende unter die Stahlkugel, der Löffel ans Ende des Bandes. Roter Schalter in die Bahn der Startkugel, Wecker auf fünf Sekunden, egal wohin.',
  ],
  parParts: 3,
  camera: { target: [0, 0.15, 0], azimuth: 12, polar: 55, distance: 2.5 },
  timeout: 14,
};
