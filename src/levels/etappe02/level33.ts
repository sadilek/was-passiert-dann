import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: nothing here is strong enough to push the giant, so the ground goes instead. He stands half on the platform, half on
 * the ice, and when the ice has gone he comes down by himself, towards the gap.
 * Trap: on the middle of the ice he only sinks and stays upright. On the edge of the platform he falls at once, and the
 * catapult throws before the marble has got in.
 */
export const level33: LevelDef = {
  n: 33, world: 'dachboden', title: 'Nasse Füße',
  goalText: 'Bring die Murmel in den Korb.',
  story: 'Am Strand stand ich mit beiden Füßen fest im Sand. Dann lief eine Welle unter mir durch und nahm den halben Strand mit. Geschubst hat mich niemand.',
  goal: [{ part: 'korb', state: 'done' }],
  fixed: [
    { id: 'eis', part: 'eisblock', x: -0.95, y: 0, z: -0.35, yaw: 0 },
    { id: 'kerze', part: 'kerze', x: -0.85, y: 0, z: -0.35, yaw: 0 },
    // Stands in the way of the giant on the front edge of the ice, from where he would fall just as well without the podest.
    { id: 'stein', part: 'domino', x: -0.95, y: 0, z: -0.25, yaw: 0 },
    { id: 'riese1', part: 'dominoriese', x: -0.95, y: 0, z: -0.1, yaw: 90 },
    { id: 'riese2', part: 'dominoriese', x: -0.95, y: 0, z: 0.1, yaw: 90 },
    { id: 'kurve', part: 'dominokurve', x: -0.95, y: 0, z: 0.45, yaw: 270, params: { richtung: 'links' } },
    { id: 'katapult', part: 'katapult', x: -0.25, y: 0, z: 0.45, yaw: 0, params: { spannung: 'stark' } },
    { id: 'band', part: 'foerderband', x: -0.4, y: 0, z: 0.1, yaw: 270, params: { dauer: true } },
    // Railings: otherwise the giant falls on the belt, rides along and gets off on the catapult, right behind the marble.
    { id: 'gelaender1', part: 'bande', x: -0.5, y: 0.1, z: 0.05, yaw: 0 },
    { id: 'gelaender2', part: 'bande', x: -0.3, y: 0.1, z: 0.05, yaw: 0 },
    { id: 'murmel', part: 'murmel', x: -0.4, y: 0.1, z: -0.1, yaw: 0 },
    { id: 'korb', part: 'korb', x: 0.75, y: 0, z: 0.45, yaw: 0, params: { anzahl: 1 } },
  ],
  inventory: [{ part: 'dominoriese', count: 1 }, { part: 'podest', count: 1, params: { hoehe: 0.1 } }, { part: 'dominoreihe', count: 1 }],
  solution: [
    { part: 'podest', x: -0.95, y: 0, z: -0.5, yaw: 0, params: { hoehe: 0.1 } },
    { part: 'dominoriese', x: -0.95, y: 0.1, z: -0.4, yaw: 90 },
    { part: 'dominoreihe', x: -0.65, y: 0, z: 0.45, yaw: 0 },
  ],
  hints: [
    'Nichts auf dem Tisch ist stark genug, um einen Riesendomino umzustoßen. Aber eine Kerze brennt schon, und neben ihr liegt Eis.',
    'Wem auf einer Seite der Boden wegschmilzt, der kippt dorthin. Der Riese braucht einen Fuß auf dem Eis und einen auf etwas, das bleibt.',
    'Stell das Podest hinten an den Eisblock, so dass beide sich berühren. Der Riesendomino steht genau auf der Fuge und schaut zu den anderen Riesen. Die Dominoreihe kommt in die Lücke zwischen der Dominokurve und dem Katapult.',
  ],
  parParts: 3, timeout: 14,
  camera: { target: [0, 0.15, 0], azimuth: 20, polar: 52, distance: 2.6 },
};
