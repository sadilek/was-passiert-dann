import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: whoever shows the wind the narrow side stays on his feet. The gust starts the row of dominoes at its far end, and that row
 * comes all the way round and has to cross the lane of the wind. Stones that walk straight across it do not care, the ones in a
 * bend are turned towards it and fall at once.
 * Trap: straight on first and the bends in the lane. Then the glove strikes before the steel ball lies in front of it.
 */
export const level111: LevelDef = {
  n: 111, world: 'sternwarte', title: 'Windschnittig',
  goalText: 'Weck den Blechroboter auf.',
  story: 'Auf der Klippe am Nordkap stehen alle Leute seitlich. Ich habe mich gerade hingestellt, wie es sich gehört. Am Parkplatz hat man mich wieder eingefangen.',
  goal: [{ part: 'roboter', state: 'done' }],
  fixed: [
    // the steel ball squeezes the bellows and rolls round to the door mat in front of the glove
    { id: 'rampe', part: 'rampe', x: -0.6, y: 0.1, z: 0.3, yaw: 90, params: { groesse: 'gross' } }, { id: 'kugel', part: 'stahlkugel', x: -0.6, y: 0.3, z: 0.4, yaw: 0 },
    { id: 'balg', part: 'blasebalg', x: -0.6, y: 0, z: -0.05, yaw: 0 },
    { id: 'bande1', part: 'bande', x: -0.6, y: 0, z: -0.5, yaw: 135 }, { id: 'bande2', part: 'bande', x: 0.6, y: 0, z: -0.5, yaw: 45 },
    { id: 'matte', part: 'druckplatte', x: 0.5, y: 0, z: -0.35, yaw: 0, params: { gewicht: 1, channel: 'rot' } },
    // the gust topples the row at the far end, it runs round the front ...
    { id: 'r0', part: 'dominoreihe', x: 0.3, y: 0, z: -0.05, yaw: 0 }, { id: 'k1', part: 'dominokurve', x: 0.6, y: 0, z: -0.05, yaw: 0, params: { richtung: 'rechts' } }, { id: 'r1', part: 'dominoreihe', x: 0.6, y: 0, z: 0.25, yaw: 270 },
    { id: 'k2', part: 'dominokurve', x: 0.6, y: 0, z: 0.55, yaw: 270, params: { richtung: 'rechts' } }, { id: 'r2', part: 'dominoreihe', x: 0.3, y: 0, z: 0.55, yaw: 180 }, { id: 'r3', part: 'dominoreihe', x: 0, y: 0, z: 0.55, yaw: 180 },
    { id: 'k3', part: 'dominokurve', x: -0.3, y: 0, z: 0.55, yaw: 180, params: { richtung: 'rechts' } },
    // ... and goes on behind the lane to the glove
    { id: 'k4', part: 'dominokurve', x: 0, y: 0, z: -0.35, yaw: 90, params: { richtung: 'rechts' } }, { id: 'handschuh', part: 'boxhandschuh', x: 0.3, y: 0, z: -0.35, yaw: 0 },
    // only a punched steel ball topples the giant; one that has missed the mat stops in front of him or at the fence
    { id: 'riese', part: 'dominoriese', x: 0.75, y: 0, z: -0.35, yaw: 0 }, { id: 'roboter', part: 'roboter', x: 1, y: 0, z: -0.35, yaw: 0, params: { channel: 'gelb' } },
    // (the fence is that long because the glove would punch any stone in front of it against the giant just as well)
    { id: 'zaun', part: 'bande', x: 0.9, y: 0, z: -0.25, yaw: 90 }, { id: 'zaun2', part: 'bande', x: 0.6, y: 0, z: -0.25, yaw: 90 },
    // the ball does not knock the last bend over by itself, with a stone it pushes in front of it
    { id: 'wand', part: 'bande', x: 0, y: 0, z: -0.45, yaw: 90 },
    // no room for a bend that is only half in the wind: it fell slowly enough for the glove to strike in time after all
    { id: 'stein', part: 'klotz', x: -0.1, y: 0, z: 0.1, yaw: 0 },
  ],
  inventory: [
    { part: 'dominokurve', count: 1, params: { richtung: 'links' } }, { part: 'dominokurve', count: 1, params: { richtung: 'rechts' } }, { part: 'dominoreihe', count: 1 },
  ],
  solution: [
    { part: 'dominokurve', x: -0.3, y: 0, z: 0.25, yaw: 90, params: { richtung: 'rechts' } },
    { part: 'dominokurve', x: 0, y: 0, z: 0.25, yaw: 0, params: { richtung: 'links' } },
    { part: 'dominoreihe', x: 0, y: 0, z: -0.05, yaw: 90 },
  ],
  hints: [
    'Der Windstoß wirft jeden Dominostein um, der ihm die breite Seite zeigt. Fallen die Steine zu früh, schlägt der Boxhandschuh zu, bevor die Stahlkugel da ist.',
    'Quer durch den Wind darf die Reihe nur geradeaus laufen. Die Kurven gehören an eine Stelle, an die er nicht hinkommt.',
    'Vorn links kommt zuerst die Kurve nach rechts, gleich daneben die Kurve nach links. Danach führt die gerade Dominoreihe durch den Wind bis zur letzten Kurve vor dem Boxhandschuh.',
  ],
  parParts: 3, timeout: 14,
  camera: { target: [0.1, 0.05, 0], azimuth: 0, polar: 50, distance: 2.4 },
};
