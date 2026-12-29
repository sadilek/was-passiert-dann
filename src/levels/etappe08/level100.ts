import type { LevelDef } from '../../sim/types.ts';

/** One hundred: a one and two noughts from exactly one hundred dominoes; with every clock one digit falls. */
export const level100: LevelDef = {
  n: 100, world: 'kueche', title: 'Hundert',
  goalText: 'Läute die Glocke und bring die Blume zum Blühen.',
  story: 'Hundert Steine habe ich aufgestellt, und er hat gewartet, bis der letzte stand. In der Nacht kam ein kleiner Falter ans Licht. Er wollte nur zu dieser einen Blume.',
  goal: [{ part: 'glocke', state: 'done' }, { part: 'blume', state: 'done' }],
  fixed: [
    // The start: a ball that knocks at the first clock
    { id: 'uhr1', part: 'kuckucksuhr', x: -1.15, y: 0, z: -0.5, yaw: 0, params: { channel: 'rot', sekunden: 3 } },
    { id: 'rampe', part: 'rampe', x: -1.1, y: 0, z: 0.05, yaw: 90, params: { groesse: 'klein' } },
    { id: 'kugel', part: 'murmel', x: -1.1, y: 0.1, z: 0.15, yaw: 0 },
    // One: twenty stones and a bell
    { id: 'e1', part: 'domino', x: -1.0, y: 0, z: -0.5, yaw: 0 },
    { id: 'e2', part: 'dominokurve', x: -0.8, y: 0, z: -0.5, yaw: 0, params: { richtung: 'rechts' } },
    { id: 'e3', part: 'dominoreihe', x: -0.8, y: 0, z: -0.2, yaw: 270 },
    { id: 'e4', part: 'dominoreihe', x: -0.8, y: 0, z: 0.1, yaw: 270 },
    { id: 'e5', part: 'domino', x: -0.8, y: 0, z: 0.3, yaw: 270 },
    { id: 'e6', part: 'domino', x: -0.8, y: 0, z: 0.35, yaw: 270 },
    { id: 'e7', part: 'domino', x: -0.8, y: 0, z: 0.4, yaw: 270 },
    { id: 'glocke', part: 'glocke', x: -0.8, y: 0, z: 0.5, yaw: 0 },
    // First nought: forty stones and a switch
    { id: 'uhr2', part: 'kuckucksuhr', x: -0.55, y: 0, z: -0.5, yaw: 0, params: { channel: 'blau', sekunden: 3 } },
    { id: 'a1', part: 'domino', x: -0.4, y: 0, z: -0.5, yaw: 0 },
    { id: 'a2', part: 'domino', x: -0.3, y: 0, z: -0.5, yaw: 0 },
    { id: 'ak1', part: 'dominokurve', x: -0.1, y: 0, z: -0.5, yaw: 0, params: { richtung: 'rechts' } },
    { id: 'ar1', part: 'dominoreihe', x: -0.1, y: 0, z: -0.2, yaw: 270 },
    { id: 'ar2', part: 'dominoreihe', x: -0.1, y: 0, z: 0.1, yaw: 270 },
    { id: 'ak2', part: 'dominokurve', x: -0.1, y: 0, z: 0.4, yaw: 270, params: { richtung: 'rechts' } },
    { id: 'al1', part: 'dominoreihe', x: -0.4, y: 0, z: 0.1, yaw: 90 },
    { id: 'al2', part: 'dominoreihe', x: -0.4, y: 0, z: -0.2, yaw: 90 },
    { id: 'schalterA', part: 'schalter', x: -0.4, y: 0, z: -0.4, yaw: 90, params: { channel: 'gruen' } },
    // Second nought: forty stones, a switch, and what the noughts are for
    { id: 'uhr3', part: 'kuckucksuhr', x: 0.15, y: 0, z: -0.5, yaw: 0, params: { channel: 'blau', sekunden: 6 } },
    { id: 'b1', part: 'domino', x: 0.3, y: 0, z: -0.5, yaw: 0 },
    { id: 'b2', part: 'domino', x: 0.4, y: 0, z: -0.5, yaw: 0 },
    { id: 'bk1', part: 'dominokurve', x: 0.6, y: 0, z: -0.5, yaw: 0, params: { richtung: 'rechts' } },
    { id: 'br1', part: 'dominoreihe', x: 0.6, y: 0, z: -0.2, yaw: 270 },
    { id: 'br2', part: 'dominoreihe', x: 0.6, y: 0, z: 0.1, yaw: 270 },
    { id: 'bk2', part: 'dominokurve', x: 0.6, y: 0, z: 0.4, yaw: 270, params: { richtung: 'rechts' } },
    { id: 'bk3', part: 'dominokurve', x: 0.3, y: 0, z: 0.4, yaw: 180, params: { richtung: 'rechts' } },
    { id: 'bl1', part: 'dominoreihe', x: 0.3, y: 0, z: 0.1, yaw: 90 },
    { id: 'bl2', part: 'dominoreihe', x: 0.3, y: 0, z: -0.2, yaw: 90 },
    { id: 'schalterB', part: 'schalter', x: 0.3, y: 0, z: -0.4, yaw: 90, params: { channel: 'gelb' } },
    { id: 'lampe', part: 'lampe', x: 0.45, y: 0, z: -0.15, yaw: 270, params: { channel: 'gelb' } },
    { id: 'blume', part: 'blume', x: 0.45, y: 0, z: 0.05, yaw: 0, params: { licht: true } },
  ],
  inventory: [
    { part: 'hoerrohr', count: 1, params: { channel: 'blau', weite: 0.3 } }, { part: 'dominokurve', count: 1 },
    { part: 'giesskanne', count: 1 }, { part: 'kuckucksuhr', count: 1, params: { channel: 'gruen', sekunden: 3 } },
  ],
  solution: [
    { part: 'dominokurve', x: -0.4, y: 0, z: 0.4, yaw: 180, params: { richtung: 'rechts' } },
    { part: 'hoerrohr', x: -1.0, y: 0, z: -0.25, yaw: 0, params: { channel: 'blau', weite: 0.3 } },
    { part: 'giesskanne', x: 0.7, y: 0, z: 0.05, yaw: 180 },
    { part: 'kuckucksuhr', x: 0.95, y: 0, z: 0.05, yaw: 180, params: { channel: 'gruen', sekunden: 3 } },
  ],
  hints: [
    'Es sind genau hundert Dominosteine, wenn du deine mitzählst. Bei jedem Kuckuck fällt eine Ziffer, und in der letzten Null wartet eine Blume auf Licht und Wasser.',
    'Die beiden blauen Uhren zieht jemand auf, der den ersten Kuckuck rufen hört. Die Gießkanne braucht einen Schubs von hinten, und dafür ist noch eine Uhr da.',
    'Das Hörrohr steht dicht neben der ersten Uhr. Die Dominokurve schließt die Lücke in der ersten Null, so wie in der zweiten. Die Gießkanne steht außen an der zweiten Null und gießt zur Blume, und gleich dahinter steht die grüne Uhr mit der Tür zur Gießkanne.',
  ],
  parParts: 4,
  // Upright windows would look along the table by themselves, and the number would lie on its side
  camera: { target: [-0.05, 0.03, 0], azimuth: 8, polar: 40, distance: 2.7, upright: { azimuth: 20, polar: 50 } },
  timeout: 26,
};
