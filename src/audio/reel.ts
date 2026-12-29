import type { Piece, Stem } from './bank.ts';

/** Cross-fade between two segments. Both contain the same music there, so nothing is heard of it. */
const FADE = 0.02;
/** The next segment is decoded and handed over this long before its turn, also if the game stalls for a while. */
const AHEAD = 5;

type Buffers = Map<Stem, AudioBuffer>;

/**
 * Plays all layers of a piece in step. A piece is cut into segments of a few seconds (build.py), of which only the current
 * and the next one are decoded: a whole world would be 115 MB. Every segment brings a little of its neighbours along.
 */
export class Reel {
  /** Volume of each layer; the owner sets it. */
  readonly layers = new Map<Stem, GainNode>();
  private playing = new Set<AudioBufferSourceNode>();
  private ready = new Map<number, Buffers>();
  private next: { i: number; at: number } | null = null;
  private busy = false;
  private over = false;

  constructor(private ctx: BaseAudioContext, readonly piece: Piece, out: AudioNode) {
    for (const stem of Object.keys(piece.meta.stems) as Stem[]) {
      const g = ctx.createGain();
      g.gain.value = 0;
      g.connect(out);
      this.layers.set(stem, g);
    }
  }

  private cut(i: number): number {
    return this.piece.meta.cuts[i]! / 48000;
  }
  private get count(): number {
    return this.piece.meta.cuts.length - 1;
  }
  private at(from: number): number {
    let i = this.count - 1;
    while (i > 0 && this.cut(i) > from) i--;
    return i;
  }

  /** Decodes what is needed to start `from` seconds after the first beat. */
  async prepare(from: number): Promise<void> {
    const i = this.at(from);
    await this.fetch(i);
    if (this.cut(i + 1) - from < 0.5) await this.fetch((i + 1) % this.count);
  }
  canStart(from: number): boolean {
    const i = this.at(from);
    return i === 0 || this.ready.has(i);
  }

  private async fetch(i: number): Promise<Buffers> {
    const known = this.ready.get(i);
    if (known) return known;
    const b = i === 0 ? this.piece.first : await this.piece.decode(i);
    this.ready.set(i, b);
    return b;
  }

  start(at: number, from = 0): void {
    const t = Math.ceil(at * this.ctx.sampleRate) / this.ctx.sampleRate;
    const i = this.at(from);
    const begin = t - (from - this.cut(i));
    const b = i === 0 ? this.piece.first : this.ready.get(i);
    if (b) this.schedule(i, begin, b, t);
    this.advance(i, begin);
    this.frame();
  }

  private advance(i: number, at: number): void {
    const last = i + 1 >= this.count;
    this.next = last && !this.piece.meta.loop ? null : { i: last ? 0 : i + 1, at: at + this.cut(i + 1) - this.cut(i) };
  }

  /** Once per frame. */
  frame(): void {
    const { next } = this;
    if (!next || this.busy || this.over || next.at - this.ctx.currentTime > AHEAD) return;
    this.busy = true;
    this.fetch(next.i).then((b) => {
      this.busy = false;
      if (this.over) return;
      this.schedule(next.i, next.at, b);
      this.ready.clear();
      this.advance(next.i, next.at);
    }, () => (this.busy = false));
  }

  /** `at`: audio time at which the segment begins; `first`: the piece only starts at this moment, somewhere inside. */
  private schedule(i: number, at: number, buffers: Buffers, first?: number): void {
    const { ctx } = this;
    const end = at + this.cut(i + 1) - this.cut(i);
    const last = i + 1 >= this.count && !this.piece.meta.loop;
    // Too late (the game stalled, a slow connection): join in where the music would be now.
    const from = first ?? Math.max(at - FADE / 2, ctx.currentTime + 0.005);
    if (from >= end) return;
    for (const [stem, buffer] of buffers) {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const g = ctx.createGain();
      g.gain.value = 0;
      g.gain.setValueAtTime(0, from);
      g.gain.linearRampToValueAtTime(1, first === undefined ? Math.max(at + FADE / 2, from + 0.005) : from + 0.002);
      src.connect(g).connect(this.layers.get(stem)!);
      src.start(from, this.piece.meta.margin + from - at);
      if (!last) {
        g.gain.setValueAtTime(1, end - FADE / 2);
        g.gain.linearRampToValueAtTime(0, end + FADE / 2);
        src.stop(end + FADE / 2);
      }
      this.playing.add(src);
      src.onended = () => {
        this.playing.delete(src);
        g.disconnect();
      };
    }
  }

  /** Ends at this audio time; no new segments from now on. */
  stop(at: number): void {
    this.over = true;
    this.next = null;
    this.ready.clear();
    for (const s of this.playing) s.stop(at);
  }
}
