import type { MaterialId } from './types.ts';

export const TICK_RATE = 240;
export const DT = 1 / TICK_RATE;
export const GRAVITY = 9.81;
/** Placement grid in metres (x, y and z). */
export const GRID = 0.05;
/** Half extents of the table top. The table is identical in every world. */
export const TABLE = { hx: 1.3, hz: 0.7, thickness: 0.06 };
/** Default build area half extents. */
export const AREA = { hx: 1.2, hz: 0.6 };
export const MAX_HEIGHT = 1.4;
/** Seconds for which a single bang or stroke of a bell counts as noise. */
export const BANG = 0.5;
/** Height of the room floor relative to the table top. */
export const FLOOR_Y = -0.9;

export const MATERIALS: Record<MaterialId, { density: number; friction: number; restitution: number }> = {
  holz: { density: 650, friction: 0.45, restitution: 0.25 },
  metall: { density: 2700, friction: 0.35, restitution: 0.25 },
  stahl: { density: 7800, friction: 0.3, restitution: 0.3 },
  glas: { density: 2500, friction: 0.25, restitution: 0.45 },
  gummi: { density: 1000, friction: 0.9, restitution: 0.8 },
  stein: { density: 2400, friction: 0.6, restitution: 0.15 },
  stoff: { density: 300, friction: 0.7, restitution: 0.05 },
  papier: { density: 250, friction: 0.5, restitution: 0.05 },
  plastik: { density: 950, friction: 0.35, restitution: 0.35 },
  eis: { density: 917, friction: 0.05, restitution: 0.1 },
};
