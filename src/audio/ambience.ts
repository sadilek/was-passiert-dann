import type { WorldId } from '../sim/index.ts';
import type { Bank } from './bank.ts';
import { db } from './mixer.ts';
import type { Mixer } from './mixer.ts';

/** Sound, shortest and longest pause in seconds, loudness, extra reverb in dB. */
type Guest = [name: string, from: number, to: number, level: number, wet?: number];

/** `bed` is set so that all rooms measure about -38 LUFS at the default volume. */
const ROOMS: Record<WorldId, { bed: number; guests: Guest[] }> = {
  werkstatt: { bed: -26, guests: [['vogel_amsel', 9, 26, -34], ['vogel_spatz', 14, 40, -37], ['holz_knack', 18, 50, -36]] },
  dachboden: { bed: -34.5, guests: [['balken', 14, 40, -34], ['vogel_taube', 20, 55, -36], ['fensterladen', 28, 75, -36, 2]] },
  kueche: { bed: -31, guests: [['kessel', 12, 34, -34], ['geschirr', 25, 70, -37], ['vogel_meise', 16, 45, -38], ['tropfen', 8, 24, -37]] },
  labor: { bed: -33, guests: [['blubbern', 6, 18, -34], ['tropfen', 7, 22, -36, 3], ['dampfstoss', 20, 60, -36], ['lichtbogen', 22, 65, -37]] },
  sternwarte: { bed: -34.5, guests: [['getriebe', 18, 50, -35], ['eule', 25, 70, -36, 3], ['grille', 8, 22, -40]] },
};
/** The grandfather clock in the attic: seconds between tick and tack. */
const CLOCK = 1.0;

/** What the room sounds like when nobody does anything: a wide bed plus rare guests from changing directions. */
export class Ambience {
  private world: WorldId | null = null;
  private ready = false;
  private bed: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private next: number[] = [];
  private tick = 0;
  private tock = false;
  private out: GainNode;

  constructor(private mixer: Mixer, private bank: Bank, into: AudioNode) {
    this.out = mixer.ctx.createGain();
    this.out.connect(into);
  }

  async want(world: WorldId): Promise<void> {
    if (world === this.world) return;
    const old = this.world;
    this.world = world;
    this.ready = false;
    this.leave(0.5);
    const names = this.names(world);
    // Out with the old room before the new one needs its memory.
    if (old) this.bank.forget(this.names(old).filter((n) => !names.includes(n)));
    await this.bank.load('raum.pak', names);
    if (this.world !== world) return;
    this.ready = true;
    this.enter();
  }

  /** The bank provides other sounds now. */
  refresh(): void {
    if (!this.ready) return;
    this.leave(0.3);
    this.enter(this.next);
  }

  private names(w: WorldId): string[] {
    return [`bett_${w}`, ...ROOMS[w].guests.map((g) => g[0]), ...(w === 'dachboden' ? ['uhr_tick'] : [])];
  }

  private enter(next?: number[]): void {
    const { ctx } = this.mixer;
    const s = this.bank.get(`bett_${this.world}`);
    if (!s?.loop) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = s.buffer;
    src.loop = true;
    [src.loopStart, src.loopEnd] = s.loop;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(db(ROOMS[this.world!].bed - s.lufs), now + 1.5);
    src.connect(gain).connect(this.out);
    src.start(now, s.loop[0] + Math.random() * (s.loop[1] - s.loop[0]));
    this.bed = { src, gain };
    // The first guest comes early, so that the room is alive from the start.
    this.next = next ?? ROOMS[this.world!].guests.map(([, from, to], i) => now + 2 + (i === 0 ? 1 : from * 0.6) + Math.random() * (to - from) * 0.6);
    this.tick = now + 1.5;
  }

  private leave(tc: number): void {
    if (!this.bed) return;
    const now = this.mixer.ctx.currentTime;
    this.bed.gain.gain.cancelScheduledValues(now);
    this.bed.gain.gain.setTargetAtTime(0, now, tc);
    this.bed.src.stop(now + tc * 7);
    this.bed = null;
  }

  /** `calm`: nothing is running. During a run the room holds its breath. */
  frame(calm: boolean): void {
    if (!this.ready || !this.world) return;
    const now = this.mixer.ctx.currentTime;
    ROOMS[this.world].guests.forEach(([name, from, to, level, wet], i) => {
      if (now < this.next[i]!) return;
      this.next[i] = now + from + Math.random() * (to - from);
      if (!calm) return;
      this.mixer.play(name, {
        level: level - Math.random() * 4, bus: 'raum', pan: (Math.random() * 2 - 1) * 0.8, rate: 0.96 + Math.random() * 0.08, ...(wet ? { wet } : {}),
      });
    });
    if (this.world !== 'dachboden') return;
    if (now > this.tick + CLOCK) this.tick = now;
    if (this.tick - now > 0.1) return;
    this.mixer.play('uhr_tick', { level: this.tock ? -42 : -41, variant: Number(this.tock), at: this.tick, bus: 'raum', pan: -0.45, wet: 2 });
    this.tock = !this.tock;
    this.tick += CLOCK;
  }

  dispose(): void {
    this.world = null;
    this.leave(0.01);
    this.out.disconnect();
  }
}
