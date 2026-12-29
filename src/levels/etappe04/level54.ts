import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: the supermarket checkout. The belt runs as long as the photocell sees light. The steel ball is too low for the beam
 * and rides past the boxing glove. A giant domino sent ahead stands in the light, the belt stops, and whatever lies behind it
 * waits too: right in front of the glove if the distance is right. Bait: a small domino is through before the belt has stopped.
 */
export const level54: LevelDef = {
  n: 54, world: 'labor', title: 'An der Kasse',
  goalText: 'Bring das Grammophon zum Spielen.',
  story: 'An der Kasse hält das Band von allein, sobald etwas im Licht steht. Meine Kugeln sind dafür zu klein und fahren einfach durch. Ich lege ihnen jetzt immer ein Baguette voraus.',
  goal: [{ part: 'grammophon', state: 'done' }],
  fixed: [
    // The checkout, from the back edge to the front
    { id: 'band1', part: 'foerderband', x: 0.1, y: 0.2, z: -0.35, yaw: 270, params: { channel: 'gruen', dauer: false } },
    { id: 'band2', part: 'foerderband', x: 0.1, y: 0.2, z: 0.15, yaw: 270, params: { channel: 'gruen', dauer: false } },
    { id: 'kugel', part: 'stahlkugel', x: 0.1, y: 0.3, z: -0.55, yaw: 0 },
    { id: 'laserpodest', part: 'podest', x: -0.3, y: 0, z: 0.2, yaw: 0, params: { hoehe: 0.3 } },
    { id: 'laser', part: 'laser', x: -0.3, y: 0.3, z: 0.2, yaw: 0, params: { channel: 'rot', dauer: true } },
    { id: 'zellenpodest', part: 'podest', x: 0.4, y: 0, z: 0.25, yaw: 0, params: { hoehe: 0.3 } },
    { id: 'zelle', part: 'fotozelle', x: 0.4, y: 0.3, z: 0.2, yaw: 0, params: { channel: 'gruen', bei: 'licht' } },
    // The cashier: a marble takes its time to reach the glove
    { id: 'zubringer', part: 'foerderband', x: -1.0, y: 0.2, z: -0.1, yaw: 0, params: { channel: 'blau', dauer: true } },
    { id: 'murmel', part: 'murmel', x: -1.2, y: 0.3, z: -0.1, yaw: 0 },
    { id: 'handpodest', part: 'podest', x: -0.15, y: 0, z: -0.1, yaw: 90, params: { hoehe: 0.3 } },
    { id: 'handschuh', part: 'boxhandschuh', x: -0.15, y: 0.3, z: -0.1, yaw: 0 },
    // Lane to the dominoes and the switch, out of reach of anything that topples from the belt or rides over its end
    { id: 'bande1', part: 'bande', x: 0.65, y: 0, z: -0.25, yaw: 90 },
    { id: 'bande2', part: 'bande', x: 0.65, y: 0, z: 0.05, yaw: 270 },
    { id: 'steine1', part: 'dominokurve', x: 1.05, y: 0, z: -0.1, yaw: 0, params: { richtung: 'rechts' } },
    { id: 'steine2', part: 'dominoreihe', x: 1.05, y: 0, z: 0.2, yaw: 270 },
    { id: 'schalter', part: 'schalter', x: 1.05, y: 0, z: 0.45, yaw: 270, params: { channel: 'gelb' } },
    { id: 'grammophon', part: 'grammophon', x: 0.75, y: 0, z: 0.4, yaw: 0, params: { channel: 'gelb' } },
  ],
  inventory: [
    { part: 'dominoriese', count: 1 }, { part: 'foerderband', count: 1, params: { channel: 'blau', dauer: true } }, { part: 'domino', count: 1 },
  ],
  solution: [
    { part: 'dominoriese', x: 0.1, y: 0.3, z: -0.25, yaw: 0 },
    { part: 'foerderband', x: -0.5, y: 0.2, z: -0.1, yaw: 0, params: { channel: 'blau', dauer: true } },
  ],
  hints: [
    'Der Boxhandschuh schlägt gut, nur zu spät. Die Stahlkugel müsste vor ihm stehen bleiben und warten.',
    'Das lange Förderband in der Mitte läuft nur, solange die Fotozelle Licht sieht. Die Kugel rollt unter dem Strahl durch. Schick etwas Großes voraus, das im Licht stehen bleibt.',
    'Der Riesendomino fährt auf dem langen Förderband mit, der Länge nach. Er steht so weit vor der Kugel, wie das Licht vom Boxhandschuh entfernt ist. Das zweite Förderband schließt links die Lücke, auf 20 cm.',
  ],
  parParts: 2,
  camera: { target: [0, 0.15, 0], azimuth: 14, polar: 52, distance: 2.5 },
  timeout: 12,
};
