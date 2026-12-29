import type { LevelDef } from '../../sim/types.ts';

/** The solution already stands on the table, only the other way round: the left half runs, the right half has three holes. */
export const level95: LevelDef = {
  n: 95, world: 'kueche', title: 'Abgeguckt',
  goalText: 'Läute beide Glocken.',
  story: 'Der Uhrmacher gegenüber hat meine Uhr nachgebaut. Gesehen hat er sie nur im Spiegel. Sie geht auf die Sekunde genau, bloß rückwärts.',
  goal: [{ part: 'glockeL', state: 'done' }, { part: 'glockeR', state: 'done' }],
  fixed: [
    { id: 'murmelL', part: 'murmel', x: -0.55, y: 0.25, z: -0.5, yaw: 0 },
    { id: 'rampeL', part: 'rampe', x: -0.65, y: 0.15, z: -0.5, yaw: 180, params: { groesse: 'klein' } },
    { id: 'kurveL', part: 'kurve', x: -0.95, y: 0.1, z: -0.5, yaw: 180, params: { richtung: 'links' } },
    { id: 'bandL', part: 'foerderband', x: -0.95, y: 0, z: -0.1, yaw: 270, params: { channel: 'gruen', dauer: true } },
    { id: 'bandeL', part: 'bande', x: -0.95, y: 0, z: 0.45, yaw: 45 },
    { id: 'reiheL', part: 'dominoreihe', x: -0.7, y: 0, z: 0.4, yaw: 0 },
    { id: 'bogenL', part: 'dominokurve', x: -0.4, y: 0, z: 0.4, yaw: 0, params: { richtung: 'links' } },
    { id: 'autoL', part: 'aufziehauto', x: -0.4, y: 0, z: 0.1, yaw: 90 },
    { id: 'glockeL', part: 'glocke', x: -0.4, y: 0, z: -0.25, yaw: 0 },
    // Fences between belt and bell: a marble that misses the belt used to roll slowly into the bell
    { id: 'zaunL', part: 'bande', x: -0.65, y: 0, z: -0.3, yaw: 0 },
    { id: 'murmelR', part: 'murmel', x: 0.55, y: 0.25, z: -0.5, yaw: 0 },
    { id: 'rampeR', part: 'rampe', x: 0.65, y: 0.15, z: -0.5, yaw: 0, params: { groesse: 'klein' } },
    { id: 'bandR', part: 'foerderband', x: 0.95, y: 0, z: -0.1, yaw: 270, params: { channel: 'gruen', dauer: true } },
    { id: 'reiheR', part: 'dominoreihe', x: 0.7, y: 0, z: 0.4, yaw: 180 },
    { id: 'autoR', part: 'aufziehauto', x: 0.4, y: 0, z: 0.1, yaw: 90 },
    { id: 'glockeR', part: 'glocke', x: 0.4, y: 0, z: -0.25, yaw: 0 },
    { id: 'zaunR', part: 'bande', x: 0.65, y: 0, z: -0.3, yaw: 0 },
  ],
  inventory: [{ part: 'kurve', count: 1 }, { part: 'bande', count: 1 }, { part: 'dominokurve', count: 1 }],
  solution: [
    { part: 'kurve', x: 0.95, y: 0.1, z: -0.5, yaw: 0, params: { richtung: 'rechts' } },
    { part: 'bande', x: 0.95, y: 0, z: 0.45, yaw: 135 },
    { part: 'dominokurve', x: 0.4, y: 0, z: 0.4, yaw: 180, params: { richtung: 'rechts' } },
  ],
  hints: [
    'Auf der einen Hälfte des Tisches steht schon alles, was auf der anderen fehlt. Nur ist dort alles andersherum, wie im Spiegel.',
    'Geh den Weg der Murmel auf der fertigen Seite mit. Hinter der Rampe kommt eine Kurve, ganz vorn eine Bande, und die Dominosteine biegen zum Auto ab.',
    'Die Kurve liegt auf 10 cm zwischen Rampe und Förderband, und ihr Pfeil zeigt zum Förderband. Die Bande steht schräg vorn an der Ecke, genau wie drüben, nur gespiegelt. Die Dominokurve schließt an die Dominoreihe an, und ihr Pfeil zeigt zum Auto.',
  ],
  parParts: 3,
  camera: { target: [0, 0.08, 0], azimuth: 0, polar: 48, distance: 2.6 },
  timeout: 12,
};
