import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: a flower is a switch. The light barrier only notices somebody who comes into the light later; whatever stands there from
 * the start counts for nothing. The beam passes just above the drooping flower, and watered it grows into the light.
 * Traps: building something into the beam; the can next to the flower as if the flower were the goal.
 */
export const level113: LevelDef = {
  n: 113, world: 'sternwarte', title: 'Die Zwergbirke',
  goalText: 'Bring das Grammophon zum Spielen.',
  story: 'Die Birken am Nordkap reichen mir bis zum Knöchel. Eine wuchs gerade, das hat man mir versichert. Ich habe mich in ihren Schatten gesetzt und gewartet.',
  goal: [{ part: 'grammophon', state: 'done' }],
  fixed: [
    { id: 'sockel1', part: 'podest', x: -1, y: 0, z: -0.35, yaw: 0, params: { hoehe: 0.1 } }, { id: 'laser', part: 'laser', x: -1, y: 0.1, z: -0.35, yaw: 0, params: { dauer: true, channel: 'rot' } },
    { id: 'sockel2', part: 'podest', x: 0.85, y: 0, z: -0.35, yaw: 0, params: { hoehe: 0.1 } }, { id: 'zelle', part: 'fotozelle', x: 0.8, y: 0.1, z: -0.35, yaw: 0, params: { bei: 'schatten', channel: 'gelb' } },
    { id: 'grammophon', part: 'grammophon', x: 1, y: 0, z: -0.1, yaw: 0, params: { channel: 'gelb' } },
    // a fence: any closer to the beam the can would cut it with its spout while tipping over, and nobody would need the flower
    ...[-0.7, -0.4, -0.1, 0.2, 0.5].map((x, i) => ({ id: `zaun${i + 1}`, part: 'bande', x, y: 0, z: -0.2, yaw: 90 })),
    { id: 'rampe', part: 'rampe', x: -0.95, y: 0, z: 0.4, yaw: 0, params: { groesse: 'klein' } }, { id: 'murmel', part: 'murmel', x: -1.05, y: 0.1, z: 0.4, yaw: 0 },
  ],
  inventory: [
    { part: 'giesskanne', count: 1 }, { part: 'blume', count: 1, params: { licht: false } }, { part: 'bande', count: 1 }, { part: 'podest', count: 1, params: { hoehe: 0.2 } },
  ],
  solution: [
    { part: 'bande', x: 0.15, y: 0, z: 0.4, yaw: 135 },
    { part: 'giesskanne', x: 0.1, y: 0, z: -0.1, yaw: 90 },
    { part: 'blume', x: 0.1, y: 0, z: -0.35, yaw: 0, params: { licht: false } },
  ],
  hints: [
    'Die Fotozelle mit dem Mond wartet darauf, dass jemand ins Licht tritt. Wer von Anfang an darin steht, zählt nicht.',
    'Die Blume lässt den Kopf hängen, der Strahl geht knapp über sie hinweg. Mit Wasser richtet sie sich auf.',
    'Stell die Blume unter den Strahl und die Gießkanne davor, mit der Tülle zur Blume. Die Bande steht vorn schräg in der Bahn der Murmel und schickt sie nach hinten gegen die Gießkanne.',
  ],
  parParts: 3, timeout: 14,
  camera: { target: [0, 0.08, 0], azimuth: 0, polar: 48, distance: 2.4 },
};
