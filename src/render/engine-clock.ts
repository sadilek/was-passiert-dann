import type { N } from './engine-tsl.ts';

/** Frames that one query set may time. */
const WORN = 2000;

/**
 * Takes the time of a frame on the clock of the graphics card. The page is no witness for that: it hears that a frame is
 * done only when no JavaScript runs. A card that works past the start of the next frame seemed to need until the end of
 * that one's JavaScript, and the resolution went down although every frame was on time.
 *
 * On a tablet the triangles of a frame begin while the pixels of the one before are still being filled, so its time
 * begins when that one is done.
 *
 * Reading the times back costs memory in WebKit: the copy from the card makes its driver hold a hundred megabytes until a
 * second after the last one. So on a tablet only some frames are timed, see `asks` in quality.ts.
 */
export class CardClock {
  /** Milliseconds the card works on a frame, smoothed. Stays 0 if it has no clock. */
  ms = 0;
  private doneAt = -Infinity;
  /** The frame before was timed as well. */
  private follows = false;
  /** How many in a row are in `ms`, and how many the query set has timed. */
  private row = 0;
  private timed = 0;

  /** @param backend of the renderer, new with every graphics device */
  constructor(private readonly backend: N) {}

  get works(): boolean {
    return !!this.backend.device && this.backend.hasTimestamp;
  }

  /**
   * Call before every frame, and what comes back when it is drawn; `tell` hears the milliseconds, some frames later. The
   * first frame of a row tells nothing, because nobody knows when the one before was done.
   *
   * @param wanted false if nobody needs the time of this frame
   */
  start(wanted = true): (tell: (ms: number) => void) => void {
    const { backend, follows } = this;
    this.follows = wanted && this.works;
    if (!this.follows) return () => {};
    this.renew();
    const timer = backend.beginTimer();
    return (tell) => {
      backend.endTimer(timer).then((t: { start: number | null; end: number | null } | null) => {
        if (!t || t.start === null || t.end === null) return;
        const ms = t.end - Math.max(t.start, this.doneAt);
        this.doneAt = t.end;
        if (!follows) this.row = 0;
        if (!follows || ms <= 0) return;
        this.ms += (ms - this.ms) * Math.max(0.1, 1 / ++this.row);
        tell(ms);
      }, () => {});
    };
  }

  /** WebKit notes at a query set every command buffer that has used it and never forgets one, just as with texture views. */
  private renew(): void {
    const pool = this.backend.timestampQueryPool;
    if (++this.timed < WORN || !pool || pool.timers.size) return;
    this.timed = 0;
    this.backend.timestampQueryPool = null; // three makes a new one
    void pool.dispose(); // what has not been read back yet is lost
  }
}
