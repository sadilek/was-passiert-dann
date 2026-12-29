import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: the bang turns the light, and the light makes the next bang. The marble pushes the mirror only once, and that first sweep
 * passes neither of the lamps: a balloon has to stand there that is good for nothing but its bang.
 * Traps: a balloon at each lamp and the third one somewhere at the edge; the ear out of earshot of one of them.
 */
export const level119: LevelDef = {
  n: 119, world: 'sternwarte', title: 'Nordlicht',
  goalText: 'Schalte beide Lampen ein.',
  story: 'Heute Nacht lief das grüne Licht einmal um den ganzen Himmel. Niemand hat es angeschoben. Mein Nachbar hat geklatscht, und da fing es noch einmal an.',
  goal: [{ part: 'lampe1', state: 'done' }, { part: 'lampe2', state: 'done' }],
  fixed: [
    { id: 'sockel1', part: 'podest', x: -1, y: 0, z: 0, yaw: 0, params: { hoehe: 0.2 } }, { id: 'laser', part: 'laser', x: -1, y: 0.2, z: 0, yaw: 0, params: { dauer: true, channel: 'rot' } },
    { id: 'sockel2', part: 'podest', x: 0, y: 0, z: 0, yaw: 0, params: { hoehe: 0.2 } }, { id: 'spiegel', part: 'drehspiegel', x: 0, y: 0.2, z: 0, yaw: 45, params: { channel: 'rot' } },
    // The first push comes from a marble, not from the cable. It starts at the back, where the light arrives last: a balloon there
    // would burst so late that the ear is still busy when the next one goes off.
    { id: 'sockel3', part: 'podest', x: 0, y: 0, z: -0.3, yaw: 90, params: { hoehe: 0.2 } }, { id: 'rampe', part: 'rampe', x: 0, y: 0.2, z: -0.3, yaw: 270, params: { groesse: 'klein' } }, { id: 'murmel', part: 'murmel', x: 0, y: 0.3, z: -0.4, yaw: 0 },
    // two lamps, each behind its own dominoes; the left row starts near the middle, for the same reason
    { id: 'reihe1', part: 'dominoreihe', x: -0.25, y: 0, z: 0.5, yaw: 180 }, { id: 'schalter1', part: 'schalter', x: -0.5, y: 0, z: 0.5, yaw: 180, params: { channel: 'blau' } }, { id: 'lampe1', part: 'lampe', x: -0.75, y: 0, z: 0.5, yaw: 0, params: { channel: 'blau' } },
    { id: 'reihe2', part: 'dominoreihe', x: 0.65, y: 0, z: 0.4, yaw: 0 }, { id: 'schalter2', part: 'schalter', x: 0.9, y: 0, z: 0.4, yaw: 0, params: { channel: 'gelb' } }, { id: 'lampe2', part: 'lampe', x: 1.1, y: 0, z: 0.5, yaw: 0, params: { channel: 'gelb' } },
  ],
  inventory: [{ part: 'ballon', count: 3, params: { faden: 0.2 } }, { part: 'hoerrohr', count: 1, params: { channel: 'rot', weite: 0.6 } }],
  solution: [
    { part: 'ballon', x: 0.35, y: 0, z: -0.25, yaw: 0, params: { faden: 0.2 } }, { part: 'ballon', x: 0.05, y: 0, z: 0.5, yaw: 0, params: { faden: 0.2 } }, { part: 'ballon', x: 0.35, y: 0, z: 0.35, yaw: 0, params: { faden: 0.2 } },
    { part: 'hoerrohr', x: 0.05, y: 0, z: 0.15, yaw: 0, params: { channel: 'rot', weite: 0.6 } },
  ],
  hints: [
    'Die Murmel stößt den Drehspiegel nur einmal an. Danach muss ihn jeder Knall weiterdrehen, und dafür braucht er ein Hörrohr.',
    'Beim ersten Schwenk kommt das Licht an keiner Dominoreihe vorbei. Ein Ballon darf auch bloß zum Knallen da sein.',
    'Ein Ballon steht rechts hinter dem Drehspiegel, dort kommt das Licht zuerst vorbei. Die beiden anderen stehen vorn, jeder am Anfang einer Dominoreihe. Das Hörrohr kommt in die Mitte, gleich vor den Drehspiegel. Tippe es an: Jeder Ballon braucht einen Punkt.',
  ],
  parParts: 4, timeout: 14,
  // from the left: seen from the front, the balloon at the left row stood right before the ear and caught every tap on it
  camera: { target: [0, 0.12, 0], azimuth: -24, polar: 50, distance: 2.6 },
};
