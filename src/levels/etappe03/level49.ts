import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: a wet spot in the middle of a fuse saves its second half for later; it can still be lit from the other end.
 * Trap: without water the cannon fires at the ice; with water too close to the start the ice never melts.
 */
export const level49: LevelDef = {
  n: 49, world: 'kueche', title: 'Für später',
  goalText: 'Bring die Lampe zum Leuchten.',
  story: 'Im Kiefernwald schlagen sie breite Schneisen, damit nicht alles auf einmal brennt. Was drüben steht, bleibt für später. Mit Kuchen ist mir das nie gelungen.',
  goal: [{ part: 'lampe', state: 'done' }],
  fixed: [
    // One fuse, lit on the left: it burns both ways, along the back to the cannon and along the front to the candle at the ice
    { id: 'zuender', part: 'kerze', x: -0.45, y: 0, z: -0.3, yaw: 0, params: { an: true } },
    { id: 'mitte', part: 'zuendschnur', x: -0.35, y: 0, z: -0.15, yaw: 90 },
    { id: 'bogenHinten', part: 'zuendschnurkurve', x: -0.35, y: 0, z: -0.45, yaw: 90, params: { richtung: 'rechts' } },
    { id: 'hinten1', part: 'zuendschnur', x: -0.05, y: 0, z: -0.45, yaw: 0 },
    { id: 'hinten2', part: 'zuendschnur', x: 0.25, y: 0, z: -0.45, yaw: 0 },
    { id: 'hinten3', part: 'zuendschnur', x: 0.55, y: 0, z: -0.45, yaw: 0 },
    { id: 'bogenVorn', part: 'zuendschnurkurve', x: -0.35, y: 0, z: 0.2, yaw: 270, params: { richtung: 'links' } },
    { id: 'vorn1', part: 'zuendschnur', x: -0.05, y: 0, z: 0.2, yaw: 0 },
    { id: 'vorn2', part: 'zuendschnur', x: 0.25, y: 0, z: 0.2, yaw: 0 },
    { id: 'kerze', part: 'kerze', x: 0.5, y: 0, z: 0.2, yaw: 0, params: { an: false } },
    { id: 'hinten4', part: 'zuendschnur', x: 0.85, y: 0, z: -0.45, yaw: 0 },
    // The ice stands in the line of fire and holds the marble that is to strike a match at the other end of the fuse
    { id: 'kanone', part: 'kanone', x: 0.6, y: 0, z: -0.3, yaw: 270, params: { winkel: 15 } },
    { id: 'sockel1', part: 'klotz', x: 0.6, y: 0, z: 0.1, yaw: 0 },
    { id: 'eis', part: 'eisblock', x: 0.6, y: 0.1, z: 0.1, yaw: 0 },
    { id: 'bahn', part: 'schiene', x: 0.4, y: 0.1, z: 0.1, yaw: 0 },
    { id: 'kugel', part: 'murmel', x: 0.3, y: 0.15, z: 0.1, yaw: 0 },
    { id: 'rampe', part: 'rampe', x: 0.8, y: 0, z: 0.1, yaw: 0, params: { groesse: 'klein' } },
    { id: 'sockel2', part: 'klotz', x: 0.6, y: 0, z: 0.3, yaw: 0 },
    { id: 'schalter', part: 'schalter', x: 0.6, y: 0.1, z: 0.3, yaw: 270, params: { channel: 'rot' } },
    { id: 'lampe', part: 'lampe', x: 0.15, y: 0, z: 0.45, yaw: 0, params: { channel: 'rot' } },
    // The starter ball for the can
    { id: 'rampe2', part: 'rampe', x: -0.85, y: 0, z: -0.15, yaw: 0, params: { groesse: 'klein' } },
    { id: 'kugel2', part: 'stahlkugel', x: -0.95, y: 0.1, z: -0.15, yaw: 0 },
    // It must not reach the ice: a matchbox there would melt it before the shot
    { id: 'kaktus', part: 'kaktus', x: 0.3, y: 0, z: -0.15, yaw: 0 },
  ],
  inventory: [{ part: 'giesskanne', count: 1 }, { part: 'bande', count: 1 }, { part: 'streichholz', count: 1 }],
  solution: [
    { part: 'giesskanne', x: 0, y: 0, z: -0.25, yaw: 45 },
    { part: 'bande', x: 1.05, y: 0, z: 0.1, yaw: 135 },
    { part: 'streichholz', x: 1, y: 0, z: -0.35, yaw: 90 },
  ],
  hints: [
    'Die Kanone schießt zu früh, das Eis steht noch davor. Hinten darf das Feuer nicht durchkommen, vorn schon.',
    'Ein nasser Fleck hält die Flamme auf. Die trockene Hälfte dahinter lässt sich später anzünden, vom anderen Ende.',
    'Die Gießkanne steht schräg in der Bahn der linken Stahlkugel und gießt hinten auf die Zündschnur, zwischen der linken Kurve und der Kanone. Die Streichholzschachtel liegt hinten rechts am Ende der Schnur, und die Bande lenkt die Murmel von der Rampe dorthin.',
  ],
  parParts: 3, timeout: 24,
  camera: { target: [0.05, 0.1, 0.05], azimuth: 0, polar: 50, distance: 2.5 },
};
