import type { LevelDef } from '../../sim/types.ts';

/**
 * Musical chairs. While the trumpet hears something the belt runs and the magnet holds the steel ball; when it falls silent everything
 * stops and the ball sits down. Three noises of different length: the bell is over too soon, the gramophone never ends, only the
 * alarm clock stops in time. The bellows under the magnet blow the rubber ball off the belt, right where it has come to rest.
 */
export const level65: LevelDef = {
  n: 65, world: 'sternwarte', title: 'Reise nach Jerusalem',
  goalText: 'Bring den Gummiball in den Korb.',
  story: 'Solange die Musik spielt, laufen alle. Hört sie auf, setzt sich jeder hin, wo er gerade ist. Es kommt also sehr darauf an, wem man zuhört.',
  goal: [{ part: 'korb', state: 'done' }],
  fixed: [
    // Musicians
    { id: 'rampe1', part: 'rampe', x: -1.05, y: 0, z: 0.5, yaw: 0, params: { groesse: 'klein' } },
    { id: 'kugel1', part: 'murmel', x: -1.15, y: 0.1, z: 0.5, yaw: 0 },
    { id: 'wecker', part: 'wecker', x: -0.65, y: 0, z: 0.5, yaw: 0, params: { channel: 'rot', ausgang: 'blau', sekunden: 2 } },
    { id: 'rampe2', part: 'rampe', x: 1.05, y: 0, z: 0.5, yaw: 180, params: { groesse: 'klein' } },
    { id: 'kugel2', part: 'murmel', x: 1.15, y: 0.1, z: 0.5, yaw: 0 },
    { id: 'glocke', part: 'glocke', x: 0.7, y: 0, z: 0.5, yaw: 0 },
    { id: 'grammophon', part: 'grammophon', x: 0.95, y: 0, z: 0.05, yaw: 0, params: { channel: 'blau' } },
    // The way round: the last belt runs backwards, away from the basket
    { id: 'band1', part: 'foerderband', x: -0.7, y: 0.2, z: 0.05, yaw: 0, params: { channel: 'gelb', dauer: false } },
    { id: 'band2', part: 'foerderband', x: -0.2, y: 0.2, z: 0.05, yaw: 0, params: { channel: 'gelb', dauer: false } },
    { id: 'band3', part: 'foerderband', x: 0.15, y: 0.2, z: -0.15, yaw: 90, params: { channel: 'gelb', dauer: false } },
    { id: 'gummiball', part: 'gummiball', x: -0.35, y: 0.3, z: 0.05, yaw: 0 },
    // The chair: the magnet lifts the steel ball off the chest on the right and drops it in the middle
    { id: 'podest1', part: 'podest', x: -0.15, y: 0, z: -0.5, yaw: 0, params: { hoehe: 0.3 } },
    { id: 'podest2', part: 'podest', x: 0.15, y: 0, z: -0.5, yaw: 0, params: { hoehe: 0.3 } },
    { id: 'podest3', part: 'podest', x: 0.45, y: 0, z: -0.5, yaw: 0, params: { hoehe: 0.3 } },
    { id: 'podest4', part: 'podest', x: 0.45, y: 0.3, z: -0.5, yaw: 0, params: { hoehe: 0.2 } },
    { id: 'stahlkugel', part: 'stahlkugel', x: 0.35, y: 0.5, z: -0.5, yaw: 0 },
    { id: 'magnet', part: 'magnet', x: 0.15, y: 0.3, z: -0.5, yaw: 90, params: { channel: 'gelb', ruhe: 'aus' } },
    { id: 'bahn', part: 'schiene', x: 0.15, y: 0.25, z: 0.25, yaw: 270 },
    { id: 'korb', part: 'korb', x: 0.15, y: 0, z: 0.45, yaw: 0, params: { anzahl: 1 } },
  ],
  inventory: [{ part: 'hoerrohr', count: 1, params: { channel: 'gelb', weite: 0.3 } }, { part: 'blasebalg', count: 1 }],
  solution: [
    { part: 'hoerrohr', x: -0.45, y: 0, z: 0.4, yaw: 180, params: { channel: 'gelb', weite: 0.3 } },
    { part: 'blasebalg', x: 0.15, y: 0.3, z: -0.5, yaw: 270 },
  ],
  hints: [
    'Solange das Hörrohr etwas hört, fahren die Förderbänder, und der Magnet hält die Stahlkugel fest. Wird es still, bleibt alles stehen, und sie fällt. Mancher Krach ist kurz, mancher lang, und mancher hört nie auf.',
    'Die Glocke ist zu schnell vorbei, das Grammophon spielt für immer. Der Wecker klingelt genau lange genug. Und wo die Stahlkugel hinfällt, sollte etwas liegen, das pustet.',
    'Das Hörrohr steht vorn links, gleich neben dem Wecker. Der Blasebalg liegt hinten auf dem Podest unter dem Magneten und zeigt nach vorn zum Korb.',
  ],
  parParts: 2,
  camera: { target: [0, 0.25, 0], azimuth: 0, polar: 54, distance: 2.6 },
  timeout: 14,
};
