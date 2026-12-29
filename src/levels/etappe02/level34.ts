import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: the balloon is stuck under the ceiling of the belt. It needs a push to the side, at its own height, and climbs
 * the rest by itself, up the shaft to the candle.
 * Trap: on the table the wind goes through under the balloon.
 * The belt hangs so high that the steel ball also passes under the balloon when it rolls over the podest alone.
 */
export const level34: LevelDef = {
  n: 34, world: 'dachboden', title: 'Unterm Dach',
  goalText: 'Starte die Rakete.',
  story: 'Mein Hut hing am Strand unter dem Dach vom Kiosk. Von unten war nichts zu machen. Ein wenig Wind von der Seite, und er war frei. Und weg.',
  goal: [{ part: 'rakete', state: 'done' }],
  fixed: [
    { id: 'ballon', part: 'ballon', x: 0, y: 0, z: -0.2, yaw: 0, params: { faden: 'ohne' } },
    { id: 'dach', part: 'foerderband', x: -0.15, y: 0.35, z: -0.2, yaw: 0, params: { dauer: true } },
    { id: 'schrank1', part: 'podest', x: 0.5, y: 0, z: -0.2, yaw: 0, params: { hoehe: 0.4 } },
    { id: 'schrank2', part: 'podest', x: 0.8, y: 0, z: -0.2, yaw: 0, params: { hoehe: 0.4 } },
    { id: 'schrank3', part: 'podest', x: 1.1, y: 0, z: -0.2, yaw: 0, params: { hoehe: 0.4 } },
    { id: 'kerze', part: 'kerze', x: 0.4, y: 0.4, z: -0.2, yaw: 0, params: { an: true } },
    { id: 'reihe', part: 'dominoreihe', x: 0.6, y: 0.4, z: -0.2, yaw: 0 },
    { id: 'streichholz', part: 'streichholz', x: 0.85, y: 0.4, z: -0.2, yaw: 0 },
    { id: 'schnur1', part: 'zuendschnurkurve', x: 1.1, y: 0.4, z: -0.2, yaw: 0, params: { richtung: 'rechts' } },
    { id: 'schrank4', part: 'podest', x: 1.1, y: 0, z: 0.05, yaw: 90, params: { hoehe: 0.4 } },
    { id: 'schnur2', part: 'zuendschnur', x: 1.1, y: 0.4, z: 0.1, yaw: 270 },
    { id: 'schrank5', part: 'podest', x: 1.1, y: 0, z: 0.35, yaw: 90, params: { hoehe: 0.4 } },
    { id: 'rakete', part: 'rakete', x: 1.1, y: 0.4, z: 0.35, yaw: 270 },
    { id: 'kugel', part: 'stahlkugel', x: -1.15, y: 0.4, z: -0.2, yaw: 0 },
    { id: 'bahn1', part: 'schiene', x: -1.05, y: 0.35, z: -0.2, yaw: 0 },
    { id: 'bahn2', part: 'schiene', x: -0.75, y: 0.3, z: -0.2, yaw: 0 },
  ],
  inventory: [{ part: 'blasebalg', count: 1 }, { part: 'podest', count: 1, params: { hoehe: 0.1 } }],
  solution: [
    { part: 'podest', x: -0.5, y: 0, z: -0.2, yaw: 0, params: { hoehe: 0.1 } },
    { part: 'blasebalg', x: -0.5, y: 0.1, z: -0.2, yaw: 0 },
  ],
  hints: [
    'Der Luftballon will nach oben und bleibt unter dem Förderband hängen. Er braucht nur einen kleinen Schubs zur Seite.',
    'Auf dem Tisch pustet der Blasebalg unter dem Luftballon hindurch. Er muss höher stehen.',
    'Stell das Podest dicht hinter das Ende der Kugelbahn und den Blasebalg mitten darauf. Die Düse zeigt zum Luftballon.',
  ],
  parParts: 2, timeout: 16,
  camera: { target: [0, 0.3, 0], azimuth: -8, polar: 62, distance: 2.6 },
};
