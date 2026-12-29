import type { LevelDef } from '../sim/types.ts';

/**
 * Idea: something has to be let go first. Weight, seesaw and marble are ready, only the rope is in the way.
 * Trap: leading the dominoes to the weight or the gallows, which do not care. The rope runs down on the far side.
 */
export const level06: LevelDef = {
  n: 6, world: 'dachboden', title: 'Am seidenen Faden',
  goalText: 'Bring die Murmel in den Korb.',
  story: 'Das Gewicht hängt seit März genau an der richtigen Stelle. Alle bewundern es. Es müsste nur einmal loslassen.',
  goal: [{ part: 'korb', state: 'done' }],
  fixed: [
    { id: 'kugel', part: 'stahlkugel', x: 1.05, y: 0.2, z: -0.55, yaw: 0 },
    { id: 'bahn1', part: 'schiene', x: 1.05, y: 0.15, z: -0.45, yaw: 270 },
    { id: 'bahn2', part: 'schiene', x: 1.05, y: 0.1, z: -0.15, yaw: 270 },
    { id: 'bahn3', part: 'schiene', x: 1.05, y: 0.05, z: 0.15, yaw: 270 },
    { id: 'bahn4', part: 'kurve', x: 1.05, y: 0, z: 0.45, yaw: 270, params: { richtung: 'rechts' } },
    { id: 'hammer', part: 'pendelhammer', x: 0.35, y: 0, z: 0.45, yaw: 180 },
    { id: 'riese', part: 'dominoriese', x: 0.25, y: 0, z: 0.45, yaw: 0 },
    { id: 'reihe1', part: 'dominoreihe', x: -0.05, y: 0, z: 0.45, yaw: 180 },
    { id: 'reihe2', part: 'dominoreihe', x: -0.35, y: 0, z: 0.45, yaw: 180 },
    { id: 'gewicht', part: 'haengegewicht', x: -0.85, y: 0, z: -0.3, yaw: 0 },
    { id: 'wippe', part: 'wippe', x: -0.45, y: 0, z: -0.3, yaw: 0 },
    { id: 'murmel', part: 'murmel', x: -0.2, y: 0.05, z: -0.3, yaw: 0 },
    { id: 'trichter', part: 'trichter', x: 0.2, y: 0.15, z: -0.25, yaw: 0 },
    { id: 'korb', part: 'korb', x: 0.2, y: 0, z: -0.25, yaw: 0, params: { anzahl: 1 } },
  ],
  inventory: [{ part: 'schere', count: 1 }, { part: 'dominokurve', count: 1 }, { part: 'dominoreihe', count: 2 }],
  solution: [
    { part: 'dominoreihe', x: -0.65, y: 0, z: 0.45, yaw: 180 },
    { part: 'dominokurve', x: -0.95, y: 0, z: 0.45, yaw: 180, params: { richtung: 'rechts' } },
    { part: 'dominoreihe', x: -0.95, y: 0, z: 0.15, yaw: 90 },
    { part: 'schere', x: -0.95, y: 0, z: -0.15, yaw: 90 },
  ],
  hints: [
    'Dem Gewicht ist egal, wer es anstößt. Es hört nur auf sein Seil.',
    'Das Seil kommt links vom Galgen senkrecht am Tisch an. Dorthin gehört die Schere, mit den Klingen am Seil. Angestoßen wird sie hinten, an der Zielscheibe.',
    'Verlängere die Dominos vorn um eine Reihe. Dann kommt die Kurve nach hinten, dann noch eine Reihe. Deren letzter Stein fällt auf die Zielscheibe der Schere.',
  ],
  parParts: 4, timeout: 14,
  camera: { target: [0, 0.2, 0], azimuth: 10, polar: 55, distance: 2.6 },
};
