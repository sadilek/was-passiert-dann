import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: going nowhere is also a way of waiting. The rubber ball passes the boxing glove three seconds too early. A second belt that
 * runs against the first keeps it jogging on the seam, right in front of the glove, until the marble has made its way round.
 * Trap: both belts forward, then the glove punches thin air.
 */
export const level85: LevelDef = {
  n: 85, world: 'dachboden', title: 'Auf der Stelle',
  goalText: 'Bring das Grammophon zum Spielen.',
  story: 'Am Flughafen lief ich auf dem Laufband in die falsche Richtung. Drei Minuten lang stand ich vor demselben Blumenladen. Dann kam ein Koffer und hat mich hinausgeschubst.',
  goal: [{ part: 'grammophon', state: 'done' }],
  fixed: [
    { id: 'rampe', part: 'rampe', x: -0.2, y: 0.1, z: 0, yaw: 0, params: { groesse: 'klein' } },
    { id: 'ball', part: 'gummiball', x: -0.3, y: 0.2, z: 0, yaw: 0 },
    // The marble takes the long way round and is late
    { id: 'band1', part: 'foerderband', x: -0.95, y: 0.05, z: 0.55, yaw: 0, params: { channel: 'blau', dauer: true } },
    { id: 'band2', part: 'foerderband', x: -0.45, y: 0.05, z: 0.55, yaw: 0, params: { channel: 'blau', dauer: true } },
    { id: 'band3', part: 'foerderband', x: 0.05, y: 0.05, z: 0.55, yaw: 0, params: { channel: 'blau', dauer: true } },
    { id: 'murmel', part: 'murmel', x: -1.1, y: 0.15, z: 0.55, yaw: 0 },
    { id: 'kurve', part: 'kurve', x: 0.45, y: 0.1, z: 0.55, yaw: 0, params: { richtung: 'links' } },
    { id: 'sockel', part: 'podest', x: 0.45, y: 0, z: 0.25, yaw: 90, params: { hoehe: 0.1 } },
    { id: 'faust', part: 'boxhandschuh', x: 0.45, y: 0.1, z: 0.2, yaw: 90 },
    // Only a punch knocks the giant over, a rolling ball never does
    { id: 'riese', part: 'dominoriese', x: 0.45, y: 0, z: -0.3, yaw: 90 },
    { id: 'schalter', part: 'schalter', x: 0.45, y: 0, z: -0.55, yaw: 90, params: { channel: 'gelb' } },
    // The giant is the only door to the switch, a ball that rolls past it finds two houses
    { id: 'haus1', part: 'podest', x: 0.25, y: 0, z: -0.45, yaw: 90, params: { hoehe: 0.2 } },
    { id: 'haus2', part: 'podest', x: 0.65, y: 0, z: -0.45, yaw: 90, params: { hoehe: 0.2 } },
    { id: 'grammophon', part: 'grammophon', x: -0.5, y: 0, z: -0.4, yaw: 0, params: { channel: 'gelb' } },
  ],
  inventory: [{ part: 'foerderband', count: 2, params: { channel: 'blau', dauer: true } }],
  solution: [
    { part: 'foerderband', x: 0.2, y: 0, z: 0, yaw: 0, params: { channel: 'blau', dauer: true } },
    { part: 'foerderband', x: 0.7, y: 0, z: 0, yaw: 180, params: { channel: 'blau', dauer: true } },
  ],
  hints: [
    'Der Gummiball ist viel früher da als die Murmel, die den Boxhandschuh auslöst. Er müsste eine Weile vor dem Boxhandschuh bleiben, obwohl er die ganze Zeit rollt.',
    'Ein Förderband bringt den Ball nach rechts. Ein zweites, das nach links läuft, bringt ihn zurück. Wo die beiden aneinanderstoßen, tritt er auf der Stelle.',
    'Das erste Förderband schließt an die Rampe an, direkt auf dem Tisch. Das zweite kommt dahinter und läuft zurück. Die Naht liegt dann genau vor dem Boxhandschuh.',
  ],
  parParts: 2,
  camera: { target: [0, 0.05, 0], azimuth: 34, polar: 44, distance: 2.6 },
  timeout: 14,
};
