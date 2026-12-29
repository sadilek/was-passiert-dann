import type { LevelDef } from '../../sim/types.ts';

/**
 * The finale, round like a ring cake: the flower stands in the hole, everything runs once around it, and it is watered last.
 * Trap: the first dominoes point straight at the flower. Watered at once, it stands up but stays shut, because nobody switches the light on.
 */
export const level50: LevelDef = {
  n: 50, world: 'kueche', title: 'Sonntagskuchen',
  goalText: 'Lass die Blume aufblühen und das Grammophon spielen.',
  story: 'Sonntags backe ich einen Kuchen mit Loch und stelle eine Blume hinein. Angeschnitten wird außen herum. Gegossen wird zum Schluss, sonst ist alles nass.',
  goal: [{ part: 'blume', state: 'done' }, { part: 'grammophon', state: 'done' }],
  fixed: [
    { id: 'blume', part: 'blume', x: 0, y: 0, z: 0, yaw: 0, params: { licht: true } },
    // From the left: marble and dominoes, straight at the flower
    { id: 'rampe1', part: 'rampe', x: -0.95, y: 0, z: 0, yaw: 0, params: { groesse: 'klein' } },
    { id: 'murmel', part: 'murmel', x: -1.05, y: 0.1, z: 0, yaw: 0 },
    { id: 'reihe', part: 'dominoreihe', x: -0.55, y: 0, z: 0, yaw: 0 },
    // Behind the flower, close past it and out to the front right
    { id: 'zuender', part: 'streichholz', x: -0.2, y: 0, z: -0.25, yaw: 0 },
    { id: 'bogen1', part: 'zuendschnurkurve', x: 0.1, y: 0, z: -0.25, yaw: 0, params: { richtung: 'rechts' } },
    { id: 'schnur1', part: 'zuendschnur', x: 0.1, y: 0, z: 0.05, yaw: 90 },
    { id: 'bogen2', part: 'zuendschnurkurve', x: 0.1, y: 0, z: 0.35, yaw: 270, params: { richtung: 'links' } },
    // One step up: firecracker for the light and the music, then the ice in front of the last ball
    { id: 'podest1', part: 'podest', x: 0.5, y: 0, z: 0.35, yaw: 0, params: { hoehe: 0.1 } },
    { id: 'podest2', part: 'podest', x: 0.8, y: 0, z: 0.35, yaw: 0, params: { hoehe: 0.1 } },
    { id: 'sockel2', part: 'klotz', x: 0.8, y: 0, z: 0.2, yaw: 0 },
    { id: 'sockel3', part: 'klotz', x: 0.8, y: 0, z: 0.1, yaw: 0 },
    { id: 'schnur2', part: 'zuendschnur', x: 0.5, y: 0.1, z: 0.35, yaw: 0 },
    { id: 'frosch', part: 'knallfrosch', x: 0.65, y: 0.1, z: 0.4, yaw: 0 },
    { id: 'bogen3', part: 'zuendschnurkurve', x: 0.8, y: 0.1, z: 0.35, yaw: 0, params: { richtung: 'links' } },
    { id: 'schalter', part: 'schalter', x: 0.35, y: 0, z: 0.5, yaw: 180, params: { channel: 'gelb' } },
    { id: 'lampe', part: 'lampe', x: -0.2, y: 0, z: 0.25, yaw: 0, params: { channel: 'gelb' } },
    { id: 'grammophon', part: 'grammophon', x: -0.65, y: 0, z: 0.5, yaw: 0, params: { channel: 'gelb' } },
    { id: 'sockel', part: 'klotz', x: 0.8, y: 0, z: 0, yaw: 0 },
    { id: 'eis', part: 'eisblock', x: 0.8, y: 0.1, z: 0, yaw: 0 },
    { id: 'bahn', part: 'schiene', x: 1, y: 0.1, z: 0, yaw: 180 },
    { id: 'kugel', part: 'stahlkugel', x: 1.1, y: 0.15, z: 0, yaw: 0 },
    { id: 'rampe2', part: 'rampe', x: 0.6, y: 0, z: 0, yaw: 180, params: { groesse: 'klein' } },
  ],
  inventory: [
    { part: 'giesskanne', count: 1 }, { part: 'dominokurve', count: 1 }, { part: 'kerze', count: 2, params: { an: false } },
  ],
  solution: [
    { part: 'dominokurve', x: -0.25, y: 0, z: 0, yaw: 0, params: { richtung: 'links' } },
    { part: 'kerze', x: 0.3, y: 0, z: 0.35, yaw: 0, params: { an: false } },
    { part: 'kerze', x: 0.8, y: 0.1, z: 0.1, yaw: 0, params: { an: false } },
    { part: 'giesskanne', x: 0.25, y: 0, z: 0, yaw: 180 },
  ],
  hints: [
    'Gießt du die Blume gleich am Anfang, richtet sie sich auf und bleibt zu. Sie braucht auch Licht, und das geht erst an, wenn die Kettenreaktion um sie herumgelaufen ist.',
    'Das Wasser kommt zuletzt, von der anderen Seite. Am Anfang müssen die Dominos der Blume ausweichen. Und eine Zündschnur klettert nicht auf eine Stufe.',
    'Die Dominokurve biegt vor der Blume nach hinten zur Streichholzschachtel ab. Eine Kerze steht vorn vor der Stufe, am Ende der Zündschnur, die andere oben direkt vor dem Eis. Die Gießkanne steht rechts von der Blume, am Fuß der Rampe, und schaut nach links.',
  ],
  parParts: 4, timeout: 26,
  camera: { target: [0, 0.1, 0], azimuth: -14, polar: 50, distance: 2.5 },
};
