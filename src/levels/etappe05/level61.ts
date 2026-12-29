import type { LevelDef } from '../../sim/types.ts';

/**
 * Introduces the ear trumpet. The robot sleeps on a lonely tower where nothing rolls up. The bell at the other end of the table is
 * loud, but nobody listens. Trap: the trumpet belongs next to the noise, not next to the one who is to wake up.
 * The trumpet hears only 30 cm far: standing in the gap of the track, where a ball could roll across it, it must not hear the bell.
 */
export const level61: LevelDef = {
  n: 61, world: 'sternwarte', title: 'Ganz Ohr',
  goalText: 'Weck den Blechroboter.',
  story: 'Im Museum schläft der Nachtwächter ganz oben im Turm. Unten haben sie eine Glocke für den Notfall. Dass er sie da oben gar nicht hört, fiel lange niemandem auf.',
  goal: [{ part: 'roboter', state: 'done' }],
  fixed: [
    { id: 'band1', part: 'foerderband', x: -0.95, y: 0.45, z: -0.5, yaw: 0, params: { channel: 'rot', dauer: true } },
    { id: 'band2', part: 'foerderband', x: -0.45, y: 0.45, z: -0.5, yaw: 0, params: { channel: 'rot', dauer: true } },
    { id: 'kugel', part: 'stahlkugel', x: -1.1, y: 0.55, z: -0.5, yaw: 0 },
    { id: 'bahn1', part: 'schiene', x: -0.05, y: 0.5, z: -0.5, yaw: 0 },
    { id: 'bahn2', part: 'kurve', x: 0.25, y: 0.45, z: -0.5, yaw: 0, params: { richtung: 'rechts' } },
    { id: 'bahn3', part: 'schiene', x: 0.25, y: 0.4, z: -0.2, yaw: 270 },
    { id: 'bahn4', part: 'schiene', x: 0.25, y: 0.35, z: 0.1, yaw: 270 },
    { id: 'bahn5', part: 'kurve', x: 0.25, y: 0.3, z: 0.4, yaw: 270, params: { richtung: 'rechts' } },
    // Gap: one rail
    { id: 'bahn6', part: 'schiene', x: -0.35, y: 0.2, z: 0.4, yaw: 180 },
    { id: 'glockenpodest', part: 'podest', x: -0.65, y: 0, z: 0.4, yaw: 0, params: { hoehe: 0.2 } },
    { id: 'glocke', part: 'glocke', x: -0.6, y: 0.2, z: 0.4, yaw: 0 },
    // The lonely tower
    { id: 'turm1', part: 'podest', x: 0.85, y: 0, z: -0.2, yaw: 0, params: { hoehe: 0.4 } },
    { id: 'turm2', part: 'podest', x: 0.85, y: 0.4, z: -0.2, yaw: 0, params: { hoehe: 0.4 } },
    { id: 'roboter', part: 'roboter', x: 0.85, y: 0.8, z: -0.2, yaw: 0, params: { channel: 'gelb' } },
  ],
  inventory: [{ part: 'hoerrohr', count: 1, params: { channel: 'gelb', weite: 0.3 } }, { part: 'schiene', count: 1 }],
  solution: [
    { part: 'schiene', x: -0.05, y: 0.25, z: 0.4, yaw: 180 },
    { part: 'hoerrohr', x: -0.65, y: 0, z: 0.2, yaw: 270, params: { channel: 'gelb', weite: 0.3 } },
  ],
  hints: [
    'Die Glocke läutet, und niemand hört es. Das Hörrohr macht aus Krach Strom. Wo ist es laut?',
    'Zuerst braucht die Bahn ihr fehlendes Stück. Das Hörrohr hört nur, was in seiner Nähe laut ist. Der Blechroboter ist zu weit weg.',
    'Die Schiene schließt vorn die Lücke zwischen Kurve und Glocke, auf 25 cm. Das Hörrohr steht auf dem Tisch, gleich neben der Glocke.',
  ],
  parParts: 2,
  camera: { target: [0, 0.35, 0], azimuth: 0, polar: 58, distance: 2.8 },
  timeout: 14,
};
