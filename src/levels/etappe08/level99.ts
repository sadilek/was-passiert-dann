import type { LevelDef } from '../../sim/types.ts';

/** The false king: the cuckoo strikes three times and never again, so send someone ahead whom the light takes for the king. */
export const level99: LevelDef = {
  n: 99, world: 'kueche', title: 'Der falsche König',
  goalText: 'Schalte die Lampe ein.',
  story: 'An Fasnacht fuhr der König durchs Dorf, und hinter der Hecke warteten sie mit Schneebällen. Getroffen haben sie einen mit Pappkrone, der etwas früher dran war.',
  goal: [{ part: 'lampe', state: 'done' }],
  fixed: [
    { id: 'band0', part: 'foerderband', x: -1.0, y: 0, z: 0, yaw: 0, params: { channel: 'rot', dauer: false } },
    { id: 'band1', part: 'foerderband', x: -0.5, y: 0, z: 0, yaw: 0, params: { channel: 'gruen', dauer: true } },
    { id: 'band2', part: 'foerderband', x: 0, y: 0, z: 0, yaw: 0, params: { channel: 'gruen', dauer: true } },
    { id: 'steg', part: 'podest', x: 0.4, y: 0, z: 0, yaw: 0, params: { hoehe: 0.1 } },
    { id: 'band3', part: 'foerderband', x: 0.8, y: 0, z: 0, yaw: 0, params: { channel: 'gruen', dauer: true } },
    { id: 'koenig', part: 'bowlingkugel', x: -1.1, y: 0.1, z: 0, yaw: 0 },
    { id: 'turm1', part: 'podest', x: -0.4, y: 0, z: -0.3, yaw: 90, params: { hoehe: 0.1 } },
    { id: 'laser', part: 'laser', x: -0.4, y: 0.1, z: -0.3, yaw: 270, params: { channel: 'gruen', dauer: true } },
    { id: 'turm2', part: 'podest', x: -0.4, y: 0, z: 0.25, yaw: 0, params: { hoehe: 0.1 } },
    { id: 'zelle', part: 'fotozelle', x: -0.4, y: 0.1, z: 0.25, yaw: 270, params: { channel: 'blau', bei: 'schatten' } },
    { id: 'turm3', part: 'podest', x: 0.45, y: 0, z: -0.2, yaw: 0, params: { hoehe: 0.1 } },
    { id: 'uhr', part: 'kuckucksuhr', x: 0.45, y: 0.1, z: -0.2, yaw: 270, params: { channel: 'blau', sekunden: 3 } },
    { id: 'platte', part: 'druckplatte', x: 1.15, y: 0, z: 0, yaw: 0, params: { channel: 'gelb', gewicht: 3 } },
    { id: 'lampe', part: 'lampe', x: 1.1, y: 0, z: -0.3, yaw: 0, params: { channel: 'gelb' } },
    { id: 'rampe', part: 'rampe', x: -0.75, y: 0, z: 0.5, yaw: 180, params: { groesse: 'klein' } },
    { id: 'start', part: 'murmel', x: -0.65, y: 0.1, z: 0.5, yaw: 0 },
    { id: 'schalter', part: 'schalter', x: -1.1, y: 0, z: 0.5, yaw: 180, params: { channel: 'rot' } },
  ],
  inventory: [{ part: 'gummiball', count: 1 }, { part: 'murmel', count: 1 }, { part: 'stahlkugel', count: 1 }],
  solution: [{ part: 'gummiball', x: -0.5, y: 0.1, z: 0, yaw: 0 }],
  hints: [
    'Die Bowlingkugel fährt durch den Laserstrahl und weckt damit selbst die Uhr. Drei Sekunden später fährt sie genau vor der Tür vorbei.',
    'Der Kuckuck schlägt nur dreimal zu, dann ist Ruhe. Es müsste jemand vor der Bowlingkugel durch den Strahl fahren.',
    'Der Gummiball ist groß genug für den Laserstrahl, die beiden anderen sind zu klein. Er liegt auf dem zweiten Förderband, kurz vor dem Strahl.',
  ],
  parParts: 1,
  camera: { target: [0, 0.1, 0], azimuth: 10, polar: 52, distance: 2.8 },
  timeout: 18,
};
