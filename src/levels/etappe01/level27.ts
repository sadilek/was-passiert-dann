import type { LevelDef } from '../../sim/types.ts';

const quay = (id: string, x: number) => ({ id, part: 'podest', x, y: 0, z: 0, yaw: 0, params: { hoehe: 0.4 } });
const block = (id: string, x: number, y: number, z: number) => ({ id, part: 'klotz', x, y, z, yaw: 0 });

/**
 * Idea: forget what a thing can do and look how big it is. Two potholes in the road, and the shelf holds nothing but toys:
 * the rubber ball fills the square one, the clockwork car the long one.
 * Trap: the cactus fits into both, but it is too tall. No ball in the shelf that goes through the funnel: put into the bend it
 * would roll straight into the basket.
 */
export const level27: LevelDef = {
  n: 27, world: 'werkstatt', title: 'Ersatzteile',
  goalText: 'Bring die Stahlkugel über die Löcher in den Korb.',
  story: 'In Altona hat jemand ein Loch im Dach mit einer Bratpfanne geflickt. Regen kommt da nicht mehr durch. Nur zum Braten muss man jetzt aufs Dach.',
  goal: [{ part: 'korb', state: 'done' }],
  fixed: [
    { id: 'kugel', part: 'stahlkugel', x: -1.15, y: 0.55, z: 0, yaw: 0 },
    { id: 'bahn1', part: 'schiene', x: -1.05, y: 0.5, z: 0, yaw: 0 }, { id: 'bahn2', part: 'schiene', x: -0.75, y: 0.45, z: 0, yaw: 0 }, { id: 'bahn3', part: 'schiene', x: -0.45, y: 0.4, z: 0, yaw: 0 },
    quay('strasse1', -0.15),
    // the short hole: 10 cm; open to the front, otherwise nobody sees from there that something is missing
    ...[0, 0.1, 0.2].flatMap((y, i) => [block(`grund${i}`, 0.05, y, 0), block(`wandV${i}`, 0.05, y, 0.1)]), ...[0, 0.1, 0.2, 0.3].map((y, i) => block(`wandH${i}`, 0.05, y, -0.1)),
    quay('strasse2', 0.25),
    // the long one: 20 cm
    { id: 'graben', part: 'podest', x: 0.5, y: 0, z: 0, yaw: 90, params: { hoehe: 0.3 } }, block('randH', 0.5, 0.3, -0.1), block('randV', 0.5, 0.3, 0.1),
    { id: 'bogen', part: 'kurve', x: 0.75, y: 0.35, z: 0, yaw: 0, params: { richtung: 'rechts' } },
    // the funnel lets the steel ball through, the rubber ball is too fat for it
    { id: 'trichter', part: 'trichter', x: 0.75, y: 0.15, z: 0.3, yaw: 0 }, { id: 'korb', part: 'korb', x: 0.75, y: 0, z: 0.3, yaw: 0, params: { anzahl: 1 } },
  ],
  inventory: [{ part: 'aufziehauto', count: 1 }, { part: 'gummiball', count: 1 }, { part: 'kaktus', count: 1 }],
  solution: [
    { part: 'gummiball', x: 0.05, y: 0.3, z: 0, yaw: 0 },
    { part: 'aufziehauto', x: 0.5, y: 0.3, z: 0, yaw: 0 },
  ],
  hints: [
    'Es kommt nicht darauf an, was die Sachen können. Schau, wie groß sie sind.',
    'In das kurze Loch passt etwas Rundes, in das lange etwas Längliches.',
    'Der Gummiball kommt in das erste Loch, das Aufziehauto längs in das zweite.',
  ],
  parParts: 2, timeout: 10,
  camera: { target: [-0.15, 0.22, 0.05], azimuth: 30, polar: 40, distance: 2.4 },
};
