import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: glass throws no shadow, but it keeps its distance. The balls roll up to the slow belt and close ranks, so two steel balls side
 * by side are one long shadow and count once. The mirror needs three knocks: only steel, glass, steel, glass, steel gives three.
 */
export const level57: LevelDef = {
  n: 57, world: 'labor', title: 'Glas zählt nicht',
  goalText: 'Bring das Grammophon zum Spielen.',
  story: 'Im Museum wirft die gläserne Vase keinen Schatten. Die Wärter daneben schon. Stehen zwei dicht beieinander, sieht es an der Wand aus wie einer.',
  goal: [{ part: 'grammophon', state: 'done' }],
  fixed: [
    // The rails reach over the belt; the balls roll down to the slow end of it and close ranks there
    { id: 'schiene1', part: 'schiene', x: -0.75, y: 0.25, z: -0.35, yaw: 0 },
    { id: 'schiene2', part: 'schiene', x: -0.45, y: 0.2, z: -0.35, yaw: 0 },
    { id: 'band', part: 'foerderband', x: -0.3, y: 0.1, z: -0.35, yaw: 0, params: { channel: 'gelb', dauer: false } },
    // The belt gives the balls backspin: without a stop under it, some rolled back past the rails and looked as if they had jumped off
    { id: 'podest3', part: 'podest', x: -0.3, y: 0, z: -0.35, yaw: 0, params: { hoehe: 0.1 } },
    // Two glass marbles occupy the open belt: steel balls laid out on it at a distance would need no glass at all
    { id: 'glas1', part: 'murmel', x: -0.1, y: 0.2, z: -0.35, yaw: 0 },
    { id: 'glas2', part: 'murmel', x: -0.2, y: 0.2, z: -0.35, yaw: 0 },
    // The light barrier passes just behind the end of the belt: one ball after the other falls through it
    { id: 'podest1', part: 'podest', x: 0.05, y: 0, z: -0.1, yaw: 0, params: { hoehe: 0.1 } },
    { id: 'laser1', part: 'laser', x: 0, y: 0.1, z: -0.1, yaw: 90, params: { channel: 'rot', dauer: true } },
    { id: 'podest2', part: 'podest', x: 0.05, y: 0, z: -0.55, yaw: 0, params: { hoehe: 0.1 } },
    { id: 'zelle1', part: 'fotozelle', x: 0, y: 0.1, z: -0.5, yaw: 90, params: { channel: 'gruen', bei: 'schatten' } },
    // The belt waits until the balls have closed ranks
    { id: 'startrampe', part: 'rampe', x: -0.95, y: 0, z: 0.55, yaw: 0, params: { groesse: 'klein' } },
    { id: 'startkugel', part: 'stahlkugel', x: -1.05, y: 0.1, z: 0.55, yaw: 0 },
    { id: 'schalter', part: 'schalter', x: 0.4, y: 0, z: 0.55, yaw: 0, params: { channel: 'gelb' } },
    // The light that has to be turned. It stands on pedestals: down on the table a stray ball rolled against the mirror and gave it the knock
    // that only the light barrier may give
    { id: 'podest4', part: 'podest', x: -0.8, y: 0, z: 0.3, yaw: 0, params: { hoehe: 0.1 } },
    { id: 'podest5', part: 'podest', x: 0.65, y: 0, z: 0.3, yaw: 0, params: { hoehe: 0.1 } },
    { id: 'podest6', part: 'podest', x: 0.65, y: 0, z: -0.15, yaw: 0, params: { hoehe: 0.1 } },
    { id: 'laser2', part: 'laser', x: -0.8, y: 0.1, z: 0.3, yaw: 0, params: { channel: 'rot', dauer: true } },
    { id: 'drehspiegel', part: 'drehspiegel', x: 0.65, y: 0.1, z: 0.3, yaw: 225, params: { channel: 'gruen' } },
    { id: 'zelle2', part: 'fotozelle', x: 0.65, y: 0.1, z: -0.15, yaw: 90, params: { channel: 'blau', bei: 'licht' } },
    { id: 'grammophon', part: 'grammophon', x: 1.0, y: 0, z: 0.05, yaw: 0, params: { channel: 'blau' } },
  ],
  inventory: [{ part: 'stahlkugel', count: 3 }, { part: 'murmel', count: 2 }],
  solution: [
    { part: 'stahlkugel', x: -0.4, y: 0.25, z: -0.35, yaw: 0 },
    { part: 'murmel', x: -0.5, y: 0.25, z: -0.35, yaw: 0 },
    { part: 'stahlkugel', x: -0.65, y: 0.3, z: -0.35, yaw: 0 },
    { part: 'murmel', x: -0.75, y: 0.3, z: -0.35, yaw: 0 },
    { part: 'stahlkugel', x: -0.85, y: 0.3, z: -0.35, yaw: 0 },
  ],
  hints: [
    'Der Drehspiegel muss dreimal weiterdrehen. Jede Stahlkugel, die durch das Licht fällt, wirft einen Schatten. Eine Glasmurmel wirft keinen.',
    'Auf dem Förderband rücken die Kugeln dicht zusammen. Zwei Stahlkugeln hintereinander machen dann nur einen einzigen Schatten. Was hält sie auseinander?',
    'Leg alle fünf Kugeln auf die beiden Schienen, immer abwechselnd. Zuerst rollt eine Stahlkugel, dann Glas, dann Stahl, dann Glas und zum Schluss wieder Stahl.',
  ],
  parParts: 5,
  camera: { target: [0, 0.15, 0], azimuth: -6, polar: 48, distance: 2.5 },
  timeout: 14,
};
