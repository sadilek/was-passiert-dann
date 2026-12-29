import { EVENING } from './bank.ts';
import type { Bank, Piece, Stem } from './bank.ts';
import { db } from './mixer.ts';
import type { Mixer } from './mixer.ts';
import { Reel } from './reel.ts';

/** Seconds the tension layer needs to arrive. */
const BUILD_UP = 8;
/** Seconds from one edition of the game to the other. */
const CHANGE_OVER = 0.9;
/** In the evening the pulse already goes along softly while building, and the music is a little darker (Hz). */
const EVENING_PULSE = 0.35;
const EVENING_TONE = 5200;

/**
 * One piece per room, and one per stage of the second notebook, in layers that run sample-synchronously: `bau` always,
 * `puls` from the next beat of a run, `spannung` over the following seconds. If there is a layer `lauf`, it takes the place
 * of `bau` from the next bar of a run. A solved level ends the piece with a cadence in the key of the room. Title and
 * credits have a single layer. All timing is audio time, so it also works in an OfflineAudioContext.
 */
export class Music {
  private name: string | null = null;
  private piece: Piece | null = null;
  private pace = 1;
  /** Pieces that could not be fetched. */
  private missing = new Set<string>();
  private reel: Reel | null = null;
  /** Audio time of a first beat of the loop. */
  private t0 = 0;
  private running = false;
  private resumeAt = Infinity;
  private resumeFade = 2;
  private sting: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private ducked: GainNode;
  private tone: BiquadFilterNode;

  constructor(private mixer: Mixer, private bank: Bank) {
    const { ctx } = mixer;
    this.tone = ctx.createBiquadFilter();
    this.tone.type = 'lowpass';
    this.tone.Q.value = 0.4;
    this.tone.frequency.value = 20000;
    this.ducked = ctx.createGain();
    this.tone.connect(this.ducked).connect(mixer.musik);
  }

  /** World id (perhaps in the evening), `reise-NN`, `titel` or `abspann`. Cross-fades as soon as the new piece is decoded. */
  async want(name: string): Promise<void> {
    if (this.missing.has(name)) name = this.roomOf(name);
    if (name === this.name) return;
    this.name = name;
    this.piece = null;
    this.running = false;
    this.fadeOut(0.5);
    this.endSting(0.3);
    this.resumeAt = Infinity;
    const piece = await this.load(name).catch((e) => {
      const room = this.roomOf(name);
      if (room === name || this.name !== name) throw e;
      // The pack of this stage is not there (yet): the room has its own music.
      this.missing.add(name);
      return this.want(room);
    });
    if (!piece) return;
    this.piece = piece;
    this.speed(this.pace);
    if (this.resumeAt === Infinity) this.resume(0.15, 1.2);
    this.loadEndings();
  }

  /** The edition has changed: the same piece goes on in the other version, at the same place. */
  async change(): Promise<void> {
    if (!this.name) return;
    const old = this.piece;
    const piece = await this.load(this.name);
    // Nothing to do if want() is still at work, or if both editions share this piece.
    if (!piece || !old || this.piece !== old || piece.from === old.from) return;
    this.piece = piece;
    this.loadEndings();
    if (!this.reel) return;
    const next = new Reel(this.mixer.ctx, piece, this.tone);
    for (;;) {
      const at = this.mixer.ctx.currentTime + 0.06;
      const place = ((((at - this.t0) % old.meta.length) + old.meta.length) % old.meta.length) / old.meta.length * piece.meta.length;
      if (next.canStart(place)) {
        this.fadeOut(CHANGE_OVER / 3, at);
        this.begin(at, CHANGE_OVER, next, place);
        return;
      }
      await next.prepare(place);
      // Meanwhile the level was solved or another edition chosen.
      if (this.piece !== piece || !this.reel) return;
    }
  }

  /** null if another piece is wanted in the meantime. */
  private async load(name: string): Promise<Piece | null> {
    for (;;) {
      const p = await this.bank.music(name, this.endings(name));
      if (this.name !== name) return null;
      if (p.from === this.bank.piece(name)?.from) return p;
    }
  }
  private endings(name: string): string[] {
    const room = this.roomOf(name);
    return [`erfolg-${room}`, `fehlschlag-${room}`].filter((n) => this.bank.piece(n));
  }
  private roomOf(name: string): string {
    return this.bank.piece(name)?.meta.raum ?? name;
  }
  private loadEndings(): void {
    const { name } = this;
    const all = this.endings(name!);
    for (const e of all) this.bank.music(e, [name!, ...all]).catch(() => undefined);
  }

  private resume(delay: number, fade: number): void {
    this.resumeAt = this.mixer.ctx.currentTime + delay;
    this.resumeFade = fade;
  }

  /** Once per frame. */
  frame(): void {
    const now = this.mixer.ctx.currentTime;
    this.reel?.frame();
    if (!this.piece || now < this.resumeAt - 0.1) return;
    this.begin(Math.max(this.resumeAt, now + 0.02), this.resumeFade);
    this.resumeAt = Infinity;
  }

  /** Starts all layers together, `from` seconds after the first beat. In the middle of a run all of them come in at once. */
  private begin(at: number, fade: number, reel = new Reel(this.mixer.ctx, this.piece!, this.tone), from?: number): void {
    this.reel = reel;
    this.t0 = at - (from ?? 0);
    const joining = from !== undefined && this.running;
    for (const [stem, { gain }] of reel.layers) {
      const idle = stem === 'puls' ? this.pulse : 0;
      if (joining ? stem === 'bau' && reel.layers.has('lauf') : stem !== 'bau' && stem !== 'mix' && !idle) continue;
      gain.setValueAtTime(0.0001, at);
      gain.linearRampToValueAtTime(joining ? 1 : idle || 1, at + fade);
    }
    reel.start(at, from);
    if (this.running && !joining) this.rise();
  }

  private rise(): void {
    const { meta: m } = this.piece!;
    const { ctx } = this.mixer;
    const next = (unit: number) => {
      const pos = ctx.currentTime + 0.04 - this.t0;
      return Math.max(ctx.currentTime, this.t0 + Math.ceil(pos / unit) * unit);
    };
    const ramp = (stem: Stem, from: number, seconds: number, to = 1) => {
      const g = this.reel?.layers.get(stem)?.gain;
      if (!g) return;
      hold(g, ctx.currentTime);
      g.setValueAtTime(g.value, from);
      g.linearRampToValueAtTime(to, from + seconds);
    };
    ramp('puls', next(m.beat), m.beat * 0.5);
    ramp('spannung', next(m.bar), BUILD_UP);
    if (!this.reel?.layers.has('lauf')) return;
    const over = m.wechsel ?? m.bar;
    ramp('lauf', next(m.bar), over);
    // Two different recordings: the old one stays a little, otherwise there would be a hole in the middle.
    ramp('bau', next(m.bar) + over * 0.25, over, 0);
  }

  private fall(tc: number): void {
    const now = this.mixer.ctx.currentTime;
    for (const [s, { gain }] of this.reel?.layers ?? []) {
      if (s === 'mix' || (s === 'bau' && !this.reel!.layers.has('lauf'))) continue;
      hold(gain, now);
      gain.setTargetAtTime(s === 'bau' ? 1 : s === 'puls' ? this.pulse : 0, now, tc);
    }
  }
  private get evening(): boolean {
    return this.name?.endsWith(EVENING) ?? false;
  }
  /** Volume of the pulse while building. */
  private get pulse(): number {
    return this.evening ? EVENING_PULSE : 0;
  }

  private fadeOut(tc: number, now = this.mixer.ctx.currentTime): void {
    if (!this.reel) return;
    for (const { gain } of this.reel.layers.values()) {
      hold(gain, now);
      gain.setTargetAtTime(0, now, tc);
    }
    this.reel.stop(now + tc * 7);
    this.reel = null;
  }

  run(): void {
    if (this.single) return;
    this.running = true;
    this.endSting(0.1);
    if (this.reel) this.rise();
    else this.resume(0.05, 0.3);
  }

  /** `after` leaves room for the thing that solved the level; `stay`: something else plays the music from now on. */
  won(after: number, stay: boolean): void {
    if (this.single) return;
    this.running = false;
    this.fadeOut(0.09);
    const seconds = this.play(`erfolg-${this.roomOf(this.name!)}`, after);
    if (stay) this.resumeAt = Infinity;
    else this.resume(after + Math.max(2, seconds - 3), 2);
  }

  failed(): void {
    if (this.single) return;
    this.running = false;
    this.fall(0.5);
    const seconds = this.play(`fehlschlag-${this.roomOf(this.name!)}`, 0.35);
    const g = this.ducked.gain;
    const now = this.mixer.ctx.currentTime;
    g.setTargetAtTime(db(-9), now, 0.25);
    g.setTargetAtTime(1, now + seconds, 0.8);
  }

  build(): void {
    if (this.single) return;
    this.running = false;
    this.endSting(0.12);
    this.fall(0.25);
    const now = this.mixer.ctx.currentTime;
    this.ducked.gain.cancelScheduledValues(now);
    this.ducked.gain.setTargetAtTime(1, now, 0.4);
    if (!this.reel && this.piece) this.resume(0.35, 1.5);
  }

  /** Slow motion: the music goes under water instead of out of tune. */
  speed(s: number): void {
    this.pace = s;
    const f = s <= 0.25 ? 900 : s <= 0.5 ? 2400 : this.evening ? EVENING_TONE : 20000;
    this.tone.frequency.setTargetAtTime(f, this.mixer.ctx.currentTime, 0.12);
  }

  private get single(): boolean {
    return this.name === null || 'mix' in (this.bank.piece(this.name)?.meta.stems ?? {});
  }

  /** Plays a short ending; returns its length. */
  private play(name: string, delay: number): number {
    const meta = this.bank.piece(name)?.meta;
    if (!meta) return 0;
    this.endSting(0.05);
    const at = this.mixer.ctx.currentTime + delay;
    this.bank.music(name, [this.name!, ...this.endings(this.name!)]).then(({ first, meta: { margin } }) => {
      const { ctx } = this.mixer;
      // Too late to be an answer to what just happened (slow connection, already back in the build phase).
      const buffer = first.get('mix');
      if (!buffer || ctx.currentTime > at + 1 || this.stingWanted !== name) return;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const gain = ctx.createGain();
      src.connect(gain).connect(this.mixer.musik);
      // From the silence just in front of the first note: decoders shift the sound by half a millisecond.
      src.start(Math.max(at, ctx.currentTime), margin - 0.003);
      this.sting = { src, gain };
    }).catch(() => undefined);
    this.stingWanted = name;
    return meta.length;
  }
  private stingWanted: string | null = null;

  private endSting(tc: number): void {
    this.stingWanted = null;
    if (!this.sting) return;
    const now = this.mixer.ctx.currentTime;
    this.sting.gain.gain.setTargetAtTime(0, now, tc);
    this.sting.src.stop(now + tc * 7);
    this.sting = null;
  }

  dispose(): void {
    this.name = null;
    this.fadeOut(0.01);
    this.endSting(0.01);
  }
}

/** Freezes a running ramp at its current value. */
function hold(p: AudioParam, now: number): void {
  if (typeof p.cancelAndHoldAtTime === 'function') p.cancelAndHoldAtTime(now);
  else {
    const v = p.value;
    p.cancelScheduledValues(now);
    p.setValueAtTime(v, now);
  }
}
