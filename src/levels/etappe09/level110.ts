import type { LevelDef } from '../../sim/types.ts';

/**
 * Finale. All there: the music plays. One leaves and rings the bell on the way out. Nobody left: the rocket may start. Gaps, each an idea
 * of this stage: the relief has to weigh as much as the guard (105), the guard has to be welcomed at the other end (101, 104), the fist
 * clears the seat (108), and something has to set it off.
 */
export const level110: LevelDef = {
  n: 110, world: 'labor', title: 'Alle, einer, keiner',
  goalText: 'Bring das Grammophon zum Spielen, läute die Glocke und lass die Rakete steigen.',
  story: 'Letzter Abend in London. Als alle da waren, begann die Musik. Als keiner mehr danebenstand, stieg die Rakete. Dazwischen saß ich.',
  goal: [{ part: 'grammophon', state: 'done' }, { part: 'glocke', state: 'done' }, { part: 'rakete', state: 'done' }],
  fixed: [
    // The post: whoever sits here keeps red alive. The way to the other end is the bare table: a ball laid out there stays where it is
    { id: 'rampe', part: 'rampe', x: -0.95, y: 0, z: -0.3, yaw: 0, params: { groesse: 'gross' } },
    { id: 'platte', part: 'druckplatte', x: -0.5, y: 0, z: -0.3, yaw: 0, params: { channel: 'rot', gewicht: 1 } },
    { id: 'wache', part: 'stahlkugel', x: -0.5, y: 0, z: -0.3, yaw: 0 },
    // The light in the hall is a guest, too. It turns away when the music starts
    { id: 'laser', part: 'laser', x: 1.1, y: 0, z: 0.55, yaw: 180, params: { channel: 'rot', dauer: true } },
    { id: 'drehspiegel', part: 'drehspiegel', x: 0.35, y: 0, z: 0.55, yaw: 45, params: { channel: 'gelb' } },
    { id: 'zelle', part: 'fotozelle', x: 0.35, y: 0, z: 0.15, yaw: 90, params: { channel: 'rot', bei: 'licht' } },
    { id: 'und', part: 'relais', x: 0, y: 0, z: 0, yaw: 0, params: { a: 'rot', b: 'blau', ausgang: 'gelb', art: 'und' } },
    { id: 'grammophon', part: 'grammophon', x: 1.05, y: 0, z: -0.35, yaw: 0, params: { channel: 'gelb' } },
    // The usher
    { id: 'band3', part: 'foerderband', x: -0.5, y: 0, z: 0.35, yaw: 90, params: { channel: 'gelb', dauer: false } },
    { id: 'glocke', part: 'glocke', x: -0.5, y: 0, z: -0.6, yaw: 0 },
    // The rocket waits until nobody is left: a laser lights the candle, the candle lights the fuse
    { id: 'nicht', part: 'relais', x: -0.75, y: 0, z: 0.05, yaw: 180, params: { a: 'rot', b: 'blau', ausgang: 'gruen', art: 'nicht' } },
    { id: 'laser2', part: 'laser', x: -1.15, y: 0, z: 0.4, yaw: 0, params: { channel: 'gruen', dauer: false } },
    { id: 'kerze', part: 'kerze', x: -0.95, y: 0, z: 0.4, yaw: 0, params: { an: false } },
    { id: 'rakete', part: 'rakete', x: -0.8, y: 0, z: 0.4, yaw: 0 },
  ],
  inventory: [
    { part: 'stahlkugel', count: 1 }, { part: 'murmel', count: 1 }, { part: 'schalter', count: 1, params: { channel: 'blau' } },
    { part: 'boxhandschuh', count: 1 },
  ],
  solution: [
    { part: 'stahlkugel', x: -1.15, y: 0.25, z: -0.3, yaw: 0 },
    { part: 'schalter', x: 0.7, y: 0, z: -0.35, yaw: 0, params: { channel: 'blau' } },
    { part: 'murmel', x: -0.5, y: 0.1, z: 0.5, yaw: 0 },
    { part: 'boxhandschuh', x: -0.5, y: 0, z: -0.05, yaw: 90 },
  ],
  hints: [
    'Die Musik braucht zwei Gäste zugleich, einen für Rot und einen für Blau. Die Rakete ist vorsichtiger: Sie steigt erst, wenn auf Rot niemand mehr ist, keine Kugel und kein Licht.',
    'Die Wache auf der Druckplatte soll nach Blau fahren, und auf ihrem Platz muss gleich der Nächste liegen. Ablösen kann sie nur jemand, der genauso schwer ist. Und wer wirft den zum Schluss wieder hinaus?',
    'Leg die Stahlkugel oben auf die Rampe und stell den Kippschalter hinten rechts vor das Grammophon, in die Bahn der Wache. Der Boxhandschuh kommt zwischen das Förderband und die Druckplatte und zeigt zur Glocke. Die Murmel legst du auf das Förderband.',
  ],
  parParts: 4,
  camera: { target: [0, 0.12, 0], azimuth: -4, polar: 48, distance: 2.55 },
  timeout: 18,
};
