import type { LevelDef } from '../sim/types.ts';

/**
 * Idea: light around two corners. The only gap in the wooden wall lies in the shadow of the brass pipe, and the ball that
 * drops out of this pipe later has to pass under the same mirrors. Bait: a fourth mirror. It can at most replace the bande.
 */
export const level13: LevelDef = {
  n: 13, world: 'labor', title: 'Spiegelkabinett',
  goalText: 'Weck den Roboter.',
  story: 'Der Roboter schläft, seit ich ihm das Fensterputzen erklärt habe. Licht geht nicht durch Holz und auch nicht durch Messing. Ich habe beides geprüft, mit der Stirn.',
  goal: [{ part: 'roboter', state: 'done' }],
  fixed: [
    { id: 'startkugel', part: 'murmel', x: -0.55, y: 0.4, z: -0.5, yaw: 0 },
    { id: 'schiene1', part: 'schiene', x: -0.6, y: 0.35, z: -0.5, yaw: 180 },
    { id: 'schiene2', part: 'schiene', x: -0.9, y: 0.3, z: -0.5, yaw: 180 },
    { id: 'kurve1', part: 'kurve', x: -1.2, y: 0.25, z: -0.5, yaw: 180, params: { richtung: 'links' } },
    { id: 'kurve2', part: 'kurve', x: -1.2, y: 0.2, z: -0.2, yaw: 270, params: { richtung: 'links' } },
    { id: 'rampe', part: 'rampe', x: -0.9, y: 0.1, z: -0.2, yaw: 0, params: { groesse: 'klein' } },
    { id: 'sockel', part: 'klotz', x: -0.65, y: 0, z: -0.2, yaw: 0 },
    { id: 'schalter', part: 'schalter', x: -0.65, y: 0.1, z: -0.2, yaw: 0, params: { channel: 'rot' } },
    { id: 'laser', part: 'laser', x: -1.05, y: 0, z: 0.2, yaw: 0, params: { channel: 'rot', dauer: false } },
    { id: 'zelle', part: 'fotozelle', x: 0.7, y: 0, z: -0.4, yaw: 90, params: { channel: 'blau', bei: 'licht' } },
    { id: 'toaster', part: 'toaster', x: -0.2, y: 0, z: -0.25, yaw: 315, params: { channel: 'blau', wurf: 'vorn' } },
    { id: 'kugel', part: 'stahlkugel', x: -0.2, y: 0.2, z: -0.25, yaw: 0 },
    { id: 'rohr', part: 'rohr', x: 0.1, y: 0, z: 0.05, yaw: 270 },
    { id: 'klotz1', part: 'podest', x: 0.45, y: 0, z: -0.25, yaw: 90, params: { hoehe: 0.2 } },
    { id: 'klotz2', part: 'klotz', x: 0.45, y: 0, z: -0.05, yaw: 0 },
    { id: 'podest', part: 'podest', x: 0.5, y: 0, z: 0.25, yaw: 0, params: { hoehe: 0.1 } },
    { id: 'klotz3', part: 'klotz', x: 0.35, y: 0, z: 0.55, yaw: 0 },
    { id: 'reihe1', part: 'dominoreihe', x: 0.55, y: 0, z: 0.45, yaw: 0 },
    { id: 'reihe2', part: 'dominokurve', x: 0.85, y: 0, z: 0.45, yaw: 0, params: { richtung: 'links' } },
    { id: 'reihe3', part: 'dominoreihe', x: 0.85, y: 0, z: 0.15, yaw: 90 },
    { id: 'prellbock', part: 'klotz', x: 1.05, y: 0, z: 0.45, yaw: 0 },
    { id: 'wecker', part: 'wecker', x: 0.85, y: 0, z: -0.1, yaw: 0, params: { channel: 'gruen', ausgang: 'gelb', sekunden: 3 } },
    // The podest keeps the rolling ball off the robot's feet: only the alarm clock may wake it
    { id: 'sockel2', part: 'podest', x: 1.05, y: 0, z: -0.15, yaw: 90, params: { hoehe: 0.1 } },
    { id: 'roboter', part: 'roboter', x: 1.05, y: 0.1, z: -0.15, yaw: 0, params: { channel: 'gelb' } },
  ],
  inventory: [
    { part: 'spiegel', count: 4 }, { part: 'trichter', count: 1 }, { part: 'bande', count: 1 },
  ],
  solution: [
    { part: 'spiegel', x: 0.25, y: 0, z: 0.2, yaw: 135 },
    { part: 'spiegel', x: 0.25, y: 0, z: 0.05, yaw: 315 },
    { part: 'spiegel', x: 0.7, y: 0, z: 0.05, yaw: 135 },
    { part: 'trichter', x: 0.1, y: 0.25, z: 0.05, yaw: 0 },
    { part: 'bande', x: 0.1, y: 0, z: 0.5, yaw: 45 },
  ],
  hints: [
    'Der Strahl muss nach hinten rechts zur Fotozelle. In der Holzwand ist nur eine Lücke frei.',
    'Die Lücke liegt genau hinter dem Rohr. Geradeaus kommt dort kein Licht hin, um zwei Ecken schon. Und in das Rohr muss später noch etwas hineinfallen.',
    'Ein Spiegel in den Strahl, kurz vor dem vorderen Podest. Der zweite dahinter, rechts neben dem Rohr. Der dritte rechts vor die Fotozelle. Der Trichter sitzt auf dem Rohr, auf 25 cm. Die Bande steht schräg vorn und lenkt die Kugel nach rechts in die Dominos.',
  ],
  parParts: 5,
  camera: { target: [0, 0.05, 0], azimuth: 15, polar: 50, distance: 2.4 },
};
