export interface P3 { x: number; y: number; z: number }

/** Milliseconds of the pointer's way that tell how fast it is. Longer is calmer, but notices later that it stops. */
const LOOK = 45;
/** The pictures of a pointer that says nothing for so long come from one that is about to stand still. */
const QUIET = 20;
/**
 * Pixels per second below which a part is where it would stand, and above which it follows the pointer alone: within its cell
 * of the grid, and if that place is somewhere else, because something stands here or an end of a track attracts it. Then
 * whoever moves with care shall see what attracts it, and only a quick hand gets past all that without the part sticking to it.
 */
const SLOW = [40, 120] as const, FAST = [160, 400] as const;
/**
 * Milliseconds from the event to the moment in which its picture is seen, as far as they are made up for by going on in the
 * same direction, and the most that may be, in pixels. More would run past the place where the hand stops.
 */
const LEAD = 34, LEAP = 72;
/** Metres between the pointer and the place meant for the part up to which that is the cell below it, and from which on it is somewhere else. */
const NEAR = 0.045, FAR = 0.09;
/** Milliseconds in which two thirds of a step are made up for. */
const EASE = 30;

const smooth = (t: number): number => {
  const k = Math.min(1, Math.max(0, t));
  return k * k * (3 - 2 * k);
};

/**
 * Where a part in the hand is shown. It would come to stand in a cell of the grid, but if it jumped from cell to cell it would
 * mostly be beside the pointer, and later than it. So while the pointer moves the part goes with it, and as soon as the
 * pointer slows down it slides to the place where it would stand. That place is found without this and only looks better.
 */
export class Glide {
  private track: { t: number; x: number; y: number }[] = [];
  private last: { base: P3; free: P3; share: number; t: number } | null = null;
  /** What is left of the last jump. */
  private slip: P3 = { x: 0, y: 0, z: 0 };

  /** The pointer is here. */
  point(t: number, x: number, y: number): void {
    const { track } = this, old = track.at(-1);
    if (old && t <= old.t) track.pop();
    // It has stood there until now.
    if (old && t - old.t > LOOK) this.track = track.slice(-1).map((p) => ({ ...p, t: t - QUIET }));
    this.track.push({ t, x, y });
    while (this.track.length > 2 && this.track[1]!.t <= t - LOOK) this.track.shift();
  }

  /** Pixels per second. */
  private speed(now: number): [number, number] {
    const a = this.track[0], b = this.track.at(-1);
    if (!a || !b || a === b || now - b.t > LOOK) return [0, 0];
    const s = Math.max(1, Math.max(b.t, now - QUIET) - a.t) / 1000;
    return [(b.x - a.x) / s, (b.y - a.y) / s];
  }

  /** By how many pixels the pointer will have moved on when the picture drawn now is seen. */
  lead(now: number): [number, number] {
    const [x, y] = this.speed(now);
    const k = (LEAD / 1000) * Math.min(1, LEAP / Math.max(1e-9, Math.hypot(x, y) * (LEAD / 1000)));
    return [x * k, y * k];
  }

  /**
   * @param base where the part would stand
   * @param free where it would be without the grid; null if it does not follow anything
   * @param ahead the same for the place where the pointer will be, see lead()
   * @returns where to show it in the picture drawn now
   */
  next(now: number, base: P3, free: P3 | null, ahead = free): P3 {
    const { last, slip } = this;
    const off = free ? Math.hypot(free.x - base.x, free.y - base.y, free.z - base.z) : Infinity;
    const away = smooth((off - NEAR) / (FAR - NEAR)), slow = SLOW[0] + away * (SLOW[1] - SLOW[0]), fast = FAST[0] + away * (FAST[1] - FAST[0]);
    const share = free ? smooth((Math.hypot(...this.speed(now)) - slow) / (fast - slow)) : 0;
    const fades = last ? Math.exp(-(now - last.t) / EASE) : 0;
    const to = ahead ?? base;
    for (const k of ['x', 'y', 'z'] as const) {
      // The way of the pointer counts at once; whatever else moves the part, like another cell or a slower pointer, is a jump.
      const before = last ? last.base[k] + last.share * (last.free[k] - last.base[k]) : 0;
      const jump = last ? base[k] + share * (last.free[k] - base[k]) - before : 0;
      slip[k] = (slip[k] - jump) * fades;
    }
    this.last = { base, free: to, share, t: now };
    const at = (k: 'x' | 'y' | 'z'): number => base[k] + share * (to[k] - base[k]) + (Math.abs(slip[k]) < 2e-4 ? 0 : slip[k]);
    return { x: at('x'), y: at('y'), z: at('z') };
  }

  /** The part is not on the table at the moment: it begins anew when it comes back. */
  leave(): void {
    this.last = null;
    this.slip = { x: 0, y: 0, z: 0 };
  }
}
