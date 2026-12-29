import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: a raised bridge is a curtain, too. The light sets the toaster off after two seconds, and the marble has to lie on it by
 * then. Where the track and the beam cross, the bridge holds both of them back and lets both go at the same moment.
 * Trap: the bridge in one of the other gaps, near the toaster. Then the marble waits, but the light does not.
 */
export const level118: LevelDef = {
  n: 118, world: 'sternwarte', title: 'Vorhang auf',
  goalText: 'Bring die Glocke zum Läuten.',
  story: 'In meinem Zimmer am Nordkap hängt ein Vorhang, schwer wie ein Teppich. Im Sommer hält er die ganze Nacht die Sonne draußen. Man sollte angezogen sein, wenn man ihn öffnet.',
  goal: [{ part: 'glocke', state: 'done' }],
  fixed: [
    { id: 'bahn0', part: 'schiene', x: -0.9, y: 0.35, z: -0.2, yaw: 0 }, { id: 'murmel', part: 'murmel', x: -1, y: 0.4, z: -0.2, yaw: 0 },
    { id: 'toaster', part: 'toaster', x: 0.25, y: 0, z: -0.2, yaw: 270, params: { wurf: 'vorn', channel: 'blau' } }, { id: 'wand', part: 'podest', x: 0.5, y: 0, z: -0.2, yaw: 0, params: { hoehe: 0.3 } },
    { id: 'turm', part: 'podest', x: 0.25, y: 0, z: 0.35, yaw: 0, params: { hoehe: 0.2 } }, { id: 'glocke', part: 'glocke', x: 0.25, y: 0.2, z: 0.35, yaw: 0 },
    // the light crosses the first gap slantwise
    { id: 'sockel1', part: 'podest', x: -1.05, y: 0, z: 0.2, yaw: 0, params: { hoehe: 0.3 } }, { id: 'laser', part: 'laser', x: -1.05, y: 0.3, z: 0.2, yaw: 45, params: { dauer: true, channel: 'gruen' } },
    { id: 'sockel2', part: 'podest', x: -0.35, y: 0, z: -0.5, yaw: 0, params: { hoehe: 0.3 } }, { id: 'zelle', part: 'fotozelle', x: -0.35, y: 0.3, z: -0.5, yaw: 45, params: { bei: 'licht', channel: 'blau' } },
    // the stagehand takes his time
    { id: 'band1', part: 'foerderband', x: -0.55, y: 0, z: 0.55, yaw: 0, params: { dauer: true, channel: 'gruen' } }, { id: 'band2', part: 'foerderband', x: -0.05, y: 0, z: 0.55, yaw: 0, params: { dauer: true, channel: 'gruen' } },
    { id: 'kugel', part: 'stahlkugel', x: -0.75, y: 0.1, z: 0.55, yaw: 0 }, { id: 'schalter', part: 'schalter', x: 0.45, y: 0, z: 0.55, yaw: 0, params: { channel: 'rot' } },
  ],
  inventory: [{ part: 'klappbruecke', count: 1, params: { channel: 'rot', ruhe: 'oben' } }, { part: 'schiene', count: 2 }],
  solution: [
    { part: 'klappbruecke', x: -0.6, y: 0.3, z: -0.2, yaw: 0, params: { channel: 'rot', ruhe: 'oben' } },
    { part: 'schiene', x: -0.3, y: 0.25, z: -0.2, yaw: 0 }, { part: 'schiene', x: 0, y: 0.2, z: -0.2, yaw: 0 },
  ],
  hints: [
    'Sobald die Fotozelle Licht sieht, zählt der Toaster zwei Sekunden und wirft. Bis dahin muss die Murmel auf ihm liegen.',
    'Eine hochgeklappte Klappbrücke hält nicht nur Kugeln auf, sondern auch Licht. Such die Stelle, an der sich die Bahn und der Strahl kreuzen.',
    'Die Klappbrücke kommt gleich hinter die erste Schiene, mitten in den Strahl. Die beiden anderen Schienen schließen sich an und führen auf den Toaster.',
  ],
  parParts: 3, timeout: 14,
  camera: { target: [-0.2, 0.15, 0], azimuth: 8, polar: 48, distance: 2.4 },
};
