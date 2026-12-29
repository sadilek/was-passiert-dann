import type { LevelDef } from '../sim/types.ts';

/**
 * Idea: a track has a direction and a height, and a funnel makes a ball forget where it came from. The track has three
 * gaps: under the funnel, at the first corner and in front of the basket. Funnel and rails are fixed, so every missing
 * piece snaps to an open end and nobody has to judge depth or height by eye.
 * Trap: the two curves turn different ways, and left for the marble is not left for whoever stands in front of the table.
 */
export const level02: LevelDef = {
  n: 2, world: 'werkstatt', title: 'Um die Ecke',
  goalText: 'Bring die Murmel in den Korb.',
  story: 'Die Murmel hat es eilig und kennt nur geradeaus. Ein Trichter bringt sie zum Nachdenken. Danach geht sie überallhin, solange es bergab geht.',
  goal: [{ part: 'korb', state: 'done' }],
  fixed: [
    { id: 'murmel', part: 'murmel', x: -0.8, y: 1.2, z: 0.5, yaw: 0 },
    { id: 'bahn1', part: 'schiene', x: -0.8, y: 1.15, z: 0.4, yaw: 90 },
    { id: 'bahn2', part: 'schiene', x: -0.8, y: 1.1, z: 0.1, yaw: 90 },
    { id: 'bahn3', part: 'schiene', x: -0.8, y: 1.05, z: -0.2, yaw: 90 },
    { id: 'bahn4', part: 'kurve', x: -0.8, y: 1, z: -0.5, yaw: 90, params: { richtung: 'rechts' } },
    { id: 'bahn5', part: 'schiene', x: -0.5, y: 0.95, z: -0.5, yaw: 0 },
    { id: 'bahn6', part: 'schiene', x: -0.2, y: 0.9, z: -0.5, yaw: 0 },
    { id: 'trichter', part: 'trichter', x: 0.15, y: 0.6, z: -0.45, yaw: 0 },
    { id: 'bahn7', part: 'schiene', x: 0.15, y: 0.35, z: -0.05, yaw: 270 },
    { id: 'bahn8', part: 'schiene', x: 0.45, y: 0.25, z: 0.25, yaw: 0 },
    { id: 'korb', part: 'korb', x: 0.75, y: 0, z: 0.5, yaw: 0, params: { anzahl: 1 } },
  ],
  inventory: [{ part: 'rampe', count: 1, params: { groesse: 'klein' } }, { part: 'kurve', count: 2 }],
  solution: [
    { part: 'rampe', x: 0.15, y: 0.4, z: -0.35, yaw: 270, params: { groesse: 'klein' } },
    { part: 'kurve', x: 0.15, y: 0.3, z: 0.25, yaw: 270, params: { richtung: 'links' } },
    { part: 'kurve', x: 0.75, y: 0.2, z: 0.25, yaw: 0, params: { richtung: 'rechts' } },
  ],
  hints: [
    'Der Trichter fängt die Murmel auf, aber darunter fällt sie ins Leere. Zähl die Lücken zwischen Trichter und Korb: Es sind drei.',
    'Die Rampe kommt unter den Trichter, die beiden Kurven an die Ecken. Zieh jedes Teil an ein offenes Schienenende, dort rastet es ein.',
    'Die Rampe führt vom Trichter nach vorn zur Schiene. Die Pfeile zeigen, wohin die Murmel rollt: an der ersten Kurve zur Schiene, an der zweiten zum Korb.',
  ],
  parParts: 3, timeout: 16,
  camera: { target: [0, 0.38, 0.02], azimuth: 12, polar: 58, distance: 2.95 },
};
