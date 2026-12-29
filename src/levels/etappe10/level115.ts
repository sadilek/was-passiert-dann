import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: the bang is faster than the ball. It switches on the magnet that plucks the cannonball out of the air, and the silence
 * after it lets the ball drop into the basket. It flies below the pole, so a magnet that is off never touches it.
 * Trap: a magnet that is always on never gives the ball back.
 */
export const level115: LevelDef = {
  n: 115, world: 'sternwarte', title: 'Aufgefangen',
  goalText: 'Bring die Kanonenkugel in den Korb.',
  story: 'Das Postschiff tutet, wenn es noch hinter dem Berg ist. Bis es anlegt, steht der ganze Ort am Steg und streckt die Arme aus. Vorbeigefahren ist es noch nie.',
  goal: [{ part: 'korb', state: 'done' }],
  fixed: [
    { id: 'kanone', part: 'kanone', x: -0.55, y: 0, z: 0, yaw: 0, params: { winkel: 30 } }, { id: 'korb', part: 'korb', x: 0.1, y: 0, z: 0, yaw: 0, params: { anzahl: 1 } },
    // nobody can put a post here that would bounce the ball back into the basket
    { id: 'kaktus', part: 'kaktus', x: 0.35, y: 0, z: 0, yaw: 0 },
    // and no ear in front of the muzzle that would throw it up and into the basket
    { id: 'absperrung', part: 'bande', x: -0.2, y: 0, z: 0, yaw: 90 },
    { id: 'schnur', part: 'zuendschnur', x: -0.85, y: 0, z: 0, yaw: 0 }, { id: 'streichholz', part: 'streichholz', x: -1.1, y: 0, z: 0, yaw: 0 },
    { id: 'rampe', part: 'rampe', x: -1.1, y: 0, z: 0.35, yaw: 90, params: { groesse: 'klein' } }, { id: 'murmel', part: 'murmel', x: -1.1, y: 0.1, z: 0.45, yaw: 0 },
  ],
  inventory: [{ part: 'magnet', count: 1, params: { channel: 'rot' } }, { part: 'hoerrohr', count: 1, params: { channel: 'rot', weite: 0.3 } }],
  solution: [
    { part: 'magnet', x: 0.1, y: 0, z: 0, yaw: 0, params: { channel: 'rot', ruhe: 'aus' } },
    { part: 'hoerrohr', x: -0.55, y: 0, z: 0.2, yaw: 0, params: { channel: 'rot', weite: 0.3 } },
  ],
  hints: [
    'Die Kugel fliegt immer über den Korb hinweg. Jemand muss sie in der Luft festhalten und dann wieder loslassen.',
    'Den Knall hört man sofort, und einen Augenblick später ist es wieder still. Das Hörrohr macht daraus Strom für den Magneten. Ohne Signal muss der Magnet aus sein, tippe ihn an und stell das um.',
    'Der Elektromagnet steht so, dass er genau über dem Korb hängt. Am Anfang ist er aus. Das Hörrohr steht neben der Kanone.',
  ],
  parParts: 2, timeout: 14,
  camera: { target: [0.05, 0.15, 0], azimuth: 8, polar: 56, distance: 2.5 },
};
