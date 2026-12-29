import type { LevelDef } from '../../sim/types.ts';

/**
 * Finale (from Kubaba: a procession in stone, drummers and trumpeters ahead, everybody else behind). Two pairs of ear and magnet, and
 * each pair does something else. Yellow is a lift: as long as the alarm clock rings, the magnet holds what the toaster has thrown up,
 * silence lets it go. Red is a drum: the bell rings itself, and with every beat the whole procession takes one step. At the end of
 * the road waits the match for the rocket. Traps: the magnet too low, then it grabs the ball before it flies; a single stroke of
 * the bell is only one step.
 */
export const level70: LevelDef = {
  n: 70, world: 'sternwarte', title: 'Der Umzug',
  goalText: 'Lass die Rakete steigen.',
  story: 'Beim Umzug geht die Musik voran, und alle anderen marschieren im Takt hinterher. Schweigt die Pauke, bleibt der ganze Zug stehen. Das Feuerwerk wartet am Ende der Straße.',
  goal: [{ part: 'rakete', state: 'done' }],
  fixed: [
    { id: 'startrampe', part: 'rampe', x: -1.1, y: 0, z: 0.45, yaw: 0, params: { groesse: 'klein' } },
    { id: 'startkugel', part: 'murmel', x: -1.2, y: 0.1, z: 0.45, yaw: 0 },
    // Starts alarm clock and toaster together: when the clock begins to ring, the ball flies, and the magnet has three seconds to calm it.
    { id: 'schalter', part: 'schalter', x: -0.8, y: 0, z: 0.45, yaw: 0, params: { channel: 'blau' } },
    { id: 'wecker', part: 'wecker', x: -0.65, y: 0, z: 0.45, yaw: 0, params: { channel: 'blau', ausgang: 'blau', sekunden: 2 } },
    // Yellow: the lift. The rails start close below the magnet, then the ball stays on them even if it falls a little off the middle.
    { id: 'toaster', part: 'toaster', x: -0.75, y: 0, z: -0.05, yaw: 0, params: { channel: 'blau', wurf: 'hoch' } },
    { id: 'trommler', part: 'stahlkugel', x: -0.75, y: 0.2, z: -0.05, yaw: 0 },
    { id: 'bahn1', part: 'schiene', x: -0.65, y: 0.5, z: -0.25, yaw: 0 },
    { id: 'bahn2', part: 'schiene', x: -0.35, y: 0.45, z: -0.25, yaw: 0 },
    { id: 'band1', part: 'foerderband', x: 0.05, y: 0.3, z: -0.25, yaw: 0, params: { channel: 'blau', dauer: true } },
    // Red: the drum, high enough that a ball lying beside the bell is still within reach of the magnet
    { id: 'podest', part: 'podest', x: 0.45, y: 0, z: -0.25, yaw: 0, params: { hoehe: 0.2 } },
    { id: 'pauke', part: 'glocke', x: 0.45, y: 0.2, z: -0.25, yaw: 0 },
    // The procession has more than a metre to go. Three seconds of alarm clock would take it 0.9 m, that must not be enough.
    { id: 'band2', part: 'foerderband', x: -0.6, y: 0.1, z: 0.2, yaw: 0, params: { channel: 'rot', dauer: false } },
    { id: 'band3', part: 'foerderband', x: -0.1, y: 0.1, z: 0.2, yaw: 0, params: { channel: 'rot', dauer: false } },
    { id: 'band4', part: 'foerderband', x: 0.4, y: 0.1, z: 0.2, yaw: 0, params: { channel: 'rot', dauer: false } },
    { id: 'zug1', part: 'stahlkugel', x: -0.5, y: 0.2, z: 0.2, yaw: 0 },
    { id: 'zug2', part: 'murmel', x: -0.65, y: 0.2, z: 0.2, yaw: 0 },
    { id: 'zug3', part: 'gummiball', x: -0.8, y: 0.2, z: 0.2, yaw: 0 },
    // Fireworks
    { id: 'streichholz', part: 'streichholz', x: 0.8, y: 0, z: 0.2, yaw: 90 },
    { id: 'schnur', part: 'zuendschnur', x: 0.8, y: 0, z: -0.05, yaw: 90 },
    { id: 'rakete', part: 'rakete', x: 0.8, y: 0, z: -0.3, yaw: 90 },
  ],
  inventory: [
    { part: 'hoerrohr', count: 1, params: { channel: 'gelb', weite: 0.3 } }, { part: 'magnet', count: 1, params: { channel: 'gelb', ruhe: 'aus' } },
    { part: 'hoerrohr', count: 1, params: { channel: 'rot', weite: 0.6 } }, { part: 'magnet', count: 1, params: { channel: 'rot', ruhe: 'aus' } },
    { part: 'podest', count: 1 },
  ],
  solution: [
    { part: 'hoerrohr', x: -0.45, y: 0, z: 0.4, yaw: 180, params: { channel: 'gelb', weite: 0.3 } },
    { part: 'podest', x: -0.75, y: 0, z: -0.45, yaw: 0, params: { hoehe: 0.3 } },
    { part: 'magnet', x: -0.75, y: 0.3, z: -0.25, yaw: 0, params: { channel: 'gelb', ruhe: 'aus' } },
    { part: 'hoerrohr', x: 0.65, y: 0, z: -0.1, yaw: 0, params: { channel: 'rot', weite: 0.6 } },
    { part: 'magnet', x: 0.45, y: 0, z: -0.25, yaw: 0, params: { channel: 'rot', ruhe: 'aus' } },
  ],
  hints: [
    'Zwei Hörrohre, zwei Magnete und zweimal Krach. Das gelbe Paar arbeitet wie ein Aufzug, das rote wie ein Trommler.',
    'Solange der Wecker klingelt, kann der gelbe Magnet die Stahlkugel oben festhalten, danach fällt sie auf die Schienen. Der rote hebt sie nach jedem Glockenschlag wieder hoch, und jeder Schlag rückt den Zug ein Stück weiter.',
    'Das gelbe Hörrohr steht vorn beim Wecker. Das Podest kommt hinter den Toaster, 30 cm hoch, mit dem gelben Magneten darauf. Der rote Magnet hängt genau über der Glocke, und das rote Hörrohr steht gleich daneben.',
  ],
  parParts: 5,
  camera: { target: [-0.05, 0.25, 0], azimuth: 0, polar: 50, distance: 2.6 },
  timeout: 26,
};
