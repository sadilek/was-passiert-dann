import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: whoever is across holds the door for the last one. The bridge is down only while somebody lies on a pressure plate, and the
 * doorman lying there cannot cross. The marble that crosses first has to land on a second plate on the same cable.
 * Trap: a plate on the near side, then the ball opens its own door and is still in front of it when it closes.
 */
export const level88: LevelDef = {
  n: 88, world: 'dachboden', title: 'Halt die Tür',
  goalText: 'Bring die Lampe zum Leuchten.',
  story: 'Vor dem Café hielt ein Herr allen die Tür auf und kam selbst nicht hinein. Erst als einer von drinnen die Klinke nahm, war er an der Reihe.',
  goal: [{ part: 'lampe', state: 'done' }],
  fixed: [
    // The doorman on his plate, and the fist that sends him off
    { id: 'band', part: 'foerderband', x: -1.05, y: 0, z: 0.05, yaw: 270, params: { channel: 'blau', dauer: true } },
    { id: 'bote', part: 'murmel', x: -1.05, y: 0.1, z: -0.15, yaw: 0 },
    { id: 'kurve', part: 'kurve', x: -1.05, y: 0.05, z: 0.45, yaw: 270, params: { richtung: 'links' } },
    { id: 'faust', part: 'boxhandschuh', x: -0.45, y: 0, z: 0.45, yaw: 0 },
    { id: 'nah', part: 'druckplatte', x: -0.2, y: 0, z: 0.45, yaw: 0, params: { channel: 'rot', gewicht: 1 } },
    { id: 'pfoertner', part: 'stahlkugel', x: -0.2, y: 0, z: 0.45, yaw: 0 },
    { id: 'bande1', part: 'bande', x: 1.1, y: 0, z: 0.45, yaw: 135 },
    { id: 'bande2', part: 'bande', x: 1.1, y: 0, z: -0.05, yaw: 225 },
    // The quay wall: without it a single curve in front of the doorman sends him straight to the lamp's plate, past the bridge
    { id: 'kai1', part: 'bande', x: 0.1, y: 0, z: 0.35, yaw: 90 },
    { id: 'kai2', part: 'bande', x: 0.4, y: 0, z: 0.35, yaw: 90 },
    { id: 'kai3', part: 'bande', x: 0.7, y: 0, z: 0.35, yaw: 90 },
    // The bridge, with the first one waiting in front of it
    { id: 'auffahrt', part: 'rampe', x: 0.75, y: 0, z: -0.05, yaw: 0, params: { groesse: 'klein' } },
    { id: 'bruecke', part: 'klappbruecke', x: 0.45, y: 0.05, z: -0.05, yaw: 180, params: { channel: 'rot', ruhe: 'oben' } },
    { id: 'erster', part: 'murmel', x: 0.55, y: 0.1, z: -0.05, yaw: 0 },
    // The way to the lamp: this plate only feels steel
    { id: 'waage', part: 'druckplatte', x: 0.15, y: 0, z: -0.35, yaw: 0, params: { channel: 'gelb', gewicht: 1 } },
    { id: 'lampe', part: 'lampe', x: -0.15, y: 0, z: -0.4, yaw: 0, params: { channel: 'gelb' } },
    // Shuts the same plate off from the right, where a ball turned back at the corner came crawling along behind the ramp
    { id: 'mole', part: 'bande', x: 0.35, y: 0, z: -0.3, yaw: 0 },
  ],
  inventory: [
    { part: 'weiche', count: 1 }, { part: 'kurve', count: 1 }, { part: 'druckplatte', count: 1, params: { channel: 'rot', gewicht: 0.2 } },
  ],
  solution: [
    { part: 'weiche', x: 0.15, y: 0, z: -0.05, yaw: 180, params: { start: 'links' } },
    { part: 'druckplatte', x: 0.15, y: 0, z: 0.25, yaw: 0, params: { channel: 'rot', gewicht: 0.2 } },
  ],
  hints: [
    'Die Brücke liegt nur unten, solange vorn jemand auf der Druckplatte liegt. Wird die Stahlkugel weggeboxt, geht die Brücke hoch, und sie steht davor.',
    'Die Murmel ist als Erste drüben. Sie könnte die Brücke für die Stahlkugel unten halten, wenn sie dort selbst auf einer Druckplatte landet.',
    'Die Weiche kommt gleich hinter die Brücke, und ihr Pfeil zeigt zuerst nach vorn. Dort liegt eine Handbreit vor ihrem Ausgang die neue Druckplatte. Die Stahlkugel rollt danach nach hinten zur Lampe.',
  ],
  parParts: 2,
  camera: { target: [0, 0.05, 0], azimuth: 0, polar: 48, distance: 2.6 },
  timeout: 12,
};
