import type { LevelDef } from '../../sim/types.ts';

const rail = (id: string, x: number, y: number) => ({ id, part: 'schiene', x, y, z: -0.15, yaw: 0 });

/**
 * The last machine: something from every journey is on the table, and every goal wakes the next one. The bell is heard by an ear,
 * the ear turns the mirror, the mirror switches the lamp on, the lamp lets the marble with the water through, the flower grows into a beam, the
 * beam starts the music, the music winds up the clock, and the cuckoo sees to the rocket.
 * Gaps: points for the two marbles, an ear near the bell, the can in front of the flower, a cell in
 * the shadow of the flower, bellows that blow round the corner.
 */
export const level120: LevelDef = {
  n: 120, world: 'sternwarte', title: 'Der letzte Satz',
  goalText: 'Bring alle zum Mitmachen, zuletzt die Rakete.',
  story: 'Zum Abschied hat das ganze Dorf gespielt. Jeder setzte erst ein, wenn er seinen Nachbarn hörte. Für den letzten Schlag hatte man mir die Pauke hingestellt.',
  // in the order in which they get done: the bud is in the beam long before it opens
  goal: ['glocke', 'lampe', 'grammophon', 'roboter', 'blume', 'rakete'].map((part) => ({ part, state: 'done' })),
  fixed: [
    // two marbles go up in the paternoster
    { id: 'anlauf', part: 'rampe', x: -1.1, y: 0, z: -0.45, yaw: 0, params: { groesse: 'klein' } }, { id: 'murmel1', part: 'murmel', x: -1.1, y: 0.05, z: -0.45, yaw: 0 }, { id: 'murmel2', part: 'murmel', x: -1.2, y: 0.1, z: -0.45, yaw: 0 },
    { id: 'aufzug', part: 'paternoster', x: -0.8, y: 0, z: -0.45, yaw: 0, params: { dauer: true, channel: 'rot' } }, { id: 'bogen', part: 'kurve', x: -0.55, y: 0.45, z: -0.45, yaw: 0, params: { richtung: 'rechts' } },
    // to the right: the bell
    rail('bahn1', -0.25, 0.35), rail('bahn2', 0.05, 0.3), rail('bahn3', 0.35, 0.25), { id: 'turm', part: 'podest', x: 0.65, y: 0, z: -0.15, yaw: 0, params: { hoehe: 0.2 } }, { id: 'glocke', part: 'glocke', x: 0.7, y: 0.2, z: -0.15, yaw: 0 },
    // to the left: over the bridge, as soon as the lamp is on, and down to the can
    { id: 'bruecke', part: 'klappbruecke', x: -0.85, y: 0.35, z: -0.15, yaw: 180, params: { channel: 'gelb', ruhe: 'oben' } }, { id: 'kehre1', part: 'kurve', x: -1.15, y: 0.3, z: -0.15, yaw: 180, params: { richtung: 'links' } },
    { id: 'kehre2', part: 'kurve', x: -1.15, y: 0.25, z: 0.15, yaw: 270, params: { richtung: 'links' } }, { id: 'abfahrt', part: 'rampe', x: -0.75, y: 0, z: 0.15, yaw: 0, params: { groesse: 'gross' } },
    // the mirror and the lamp
    { id: 'laser1', part: 'laser', x: 0.8, y: 0, z: 0.5, yaw: 180, params: { dauer: true, channel: 'rot' } }, { id: 'spiegel', part: 'drehspiegel', x: 0.45, y: 0, z: 0.5, yaw: 315, params: { channel: 'rot' } },
    { id: 'zelle1', part: 'fotozelle', x: 0.45, y: 0, z: 0.25, yaw: 90, params: { bei: 'licht', channel: 'gelb' } }, { id: 'lampe', part: 'lampe', x: 0.2, y: 0, z: 0.3, yaw: 0, params: { channel: 'gelb' } },
    // the beam above the flower and the music
    { id: 'sockel1', part: 'podest', x: 0, y: 0, z: 0.5, yaw: 90, params: { hoehe: 0.1 } }, { id: 'laser2', part: 'laser', x: 0, y: 0.1, z: 0.5, yaw: 90, params: { dauer: true, channel: 'rot' } },
    { id: 'sockel2', part: 'podest', x: 0, y: 0, z: -0.3, yaw: 0, params: { hoehe: 0.1 } }, { id: 'blume', part: 'blume', x: 0, y: 0, z: 0.15, yaw: 0, params: { licht: true } },
    { id: 'grammophon', part: 'grammophon', x: 0.55, y: 0, z: -0.5, yaw: 0, params: { channel: 'blau' } }, { id: 'ohr', part: 'hoerrohr', x: 0.3, y: 0, z: -0.5, yaw: 180, params: { weite: 0.3, channel: 'gruen' } },
    // the cuckoo, the bellows' lane and the rocket
    { id: 'steg1', part: 'podest', x: 1, y: 0, z: -0.45, yaw: 90, params: { hoehe: 0.1 } }, { id: 'steg2', part: 'podest', x: 1, y: 0, z: -0.15, yaw: 90, params: { hoehe: 0.1 } },
    { id: 'uhr', part: 'kuckucksuhr', x: 1, y: 0.1, z: -0.5, yaw: 270, params: { sekunden: 9, channel: 'gruen' } }, { id: 'kugel', part: 'stahlkugel', x: 1, y: 0.1, z: -0.35, yaw: 0 },
    { id: 'roboter', part: 'roboter', x: -0.65, y: 0, z: 0.5, yaw: 0, params: { channel: 'gruen' } }, { id: 'prellbock', part: 'klotz', x: 1, y: 0, z: 0.5, yaw: 0 },
    { id: 'reihe', part: 'dominoreihe', x: 0.6, y: 0, z: 0.1, yaw: 180 }, { id: 'streichholz', part: 'streichholz', x: 0.35, y: 0, z: 0.1, yaw: 180 },
    { id: 'schnur1', part: 'zuendschnur', x: 0.2, y: 0, z: -0.05, yaw: 90 }, { id: 'schnur2', part: 'zuendschnur', x: 0.2, y: 0, z: -0.35, yaw: 90 }, { id: 'schnur3', part: 'zuendschnur', x: 0.05, y: 0, z: -0.5, yaw: 180 }, { id: 'rakete', part: 'rakete', x: -0.25, y: 0, z: -0.5, yaw: 180 },
  ],
  inventory: [
    { part: 'weiche', count: 1 }, { part: 'kurve', count: 1 }, { part: 'giesskanne', count: 1 }, { part: 'hoerrohr', count: 1, params: { channel: 'rot', weite: 0.3 } }, { part: 'fotozelle', count: 1, params: { bei: 'schatten', channel: 'blau' } }, { part: 'blasebalg', count: 1 },
  ],
  solution: [
    { part: 'weiche', x: -0.55, y: 0.4, z: -0.15, yaw: 270, params: { start: 'links' } },
    { part: 'giesskanne', x: -0.25, y: 0, z: 0.15, yaw: 0 },
    { part: 'fotozelle', x: 0, y: 0.1, z: -0.3, yaw: 90, params: { bei: 'schatten', channel: 'blau' } },
    { part: 'hoerrohr', x: 0.75, y: 0, z: 0, yaw: 0, params: { channel: 'rot', weite: 0.3 } },
    { part: 'blasebalg', x: 1, y: 0, z: 0.1, yaw: 180 },
  ],
  hints: [
    'Jedes Ziel weckt das nächste. Geh der Reihe nach und schau, wer auf wen wartet: Glocke, Lampe, Blume, Musik, Roboter, Kuckuck, Rakete.',
    'Zwei Murmeln brauchen zwei Wege. Wer eine Glocke hören soll, muss nah bei ihr stehen, und wer einen Schatten sehen soll, gehört hinter die Blume. Um die Ecke kommt nur der Wind.',
    'Die Weiche hängt links oben hinter der Kurve. Die Gießkanne steht am Ende der langen Rampe, das Hörrohr dicht neben der Glocke. Die Fotozelle kommt hinter der Blume auf das niedrige Podest und schaut in den Strahl. Der Blasebalg steht rechts am Ende des Stegs und pustet nach links.',
  ],
  parParts: 5, timeout: 45,
  // upright from the front left, where the balls start: from the right the lift stood in front of them
  camera: { target: [0, 0.15, 0], azimuth: 0, polar: 46, distance: 2.6, upright: { azimuth: -60, polar: 46 } },
};
