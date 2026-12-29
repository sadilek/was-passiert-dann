import { LEVELS } from '../levels/index.ts';
import { cardsOf, getPart, hasPart } from '../sim/index.ts';
import { ANSAGEN, levelId, STIMMEN } from '../ui/texte.ts';
import { db } from './mixer.ts';
import type { Mixer } from './mixer.ts';
import { fetchAudio } from './bank.ts';
import type { Edition } from './bank.ts';

/** `plus/stimme/index.json`, written by pipeline/audio/stimme.py. The recording is `plus/stimme/<id>.webm`. */
type Voices = Record<string, { /** Seconds. */ s: number; /** LUFS. */ l: number }>;

/** Loudness of the voice at full volume. */
const VOICE = -17.5;
const PEN = -33;
/** Letters per second, punctuation counted as in `weight`. No human writes that fast, but nobody wants to wait either. */
const PACE = 30;
/** Longer texts are written faster, so that the pen never needs more than this. */
const LONGEST = 13;
/** Lengths in seconds of the pen sounds `feder_1` … `feder_4` (pipeline/audio/sfx.py). */
const STROKES = [0.12, 0.2, 0.32, 0.5];

/** Share of the time of a word in which the pen touches the paper; then it moves on to the next one. */
const LIFTED = 0.84;

/** Same pauses as in src/ui/tale.ts: the interface uncovers the words at exactly these moments. */
const weight = (w: string): number => w.length + (/[.!?…]["“]?$/.test(w) ? 9 : /[,;:]$/.test(w) ? 4 : 1);

export interface Word {
  /** Seconds from the beginning, and how long the pen touches the paper. */
  at: number;
  length: number;
  /** Ends a sentence. */
  stop: boolean;
}
/** When the pen writes which word. */
export function penPlan(text: string): { words: Word[]; seconds: number } {
  const list = text.split(/\s+/).filter(Boolean);
  const total = list.reduce((s, w) => s + weight(w), 0);
  const seconds = Math.min(LONGEST, total / PACE);
  let at = 0;
  const words = list.map((w) => {
    const word = { at: (at / total) * seconds, length: (Math.min(weight(w), w.length + 1) / total) * seconds, stop: /[.!?…]["“]?$/.test(w) };
    at += weight(w);
    return word;
  });
  return { words, seconds };
}

/** Everything Adele writes, by the ids of src/ui/texte.ts. */
export function textOf(id: string): string {
  return STIMMEN[id] ?? LEVELS.find((l) => levelId(l.n) === id)?.story ?? '';
}

/** Everything there may be a recording of: also what is print, not her handwriting (goals, hints, parts, remarks). Same as `texts()` in pipeline/audio/stimme.py. */
export function spokenOf(id: string): string {
  const [, card, part] = /^teil-((\w+)(?:-\w+)?)$/.exec(id) ?? [];
  if (part) {
    const text = hasPart(part) && cardsOf(getPart(part)).find((c) => c.id === card)?.text;
    return text ? `${getPart(part).name}. ${text}` : '';
  }
  if (id in ANSAGEN) return ANSAGEN[id as keyof typeof ANSAGEN];
  const [, n, was, i] = /^level-(\d+)-(ziel|tipp)(?:-(\d))?$/.exec(id) ?? [];
  if (!n) return textOf(id);
  const l = LEVELS.find((x) => x.n === Number(n));
  if (!l) return '';
  return was === 'ziel' ? `${l.title}${/[.!?]$/.test(l.title) ? '' : '.'} ${l.goalText}` : (l.hints[Number(i) - 1] ?? '');
}

/** Adele: her voice in `plus`, her pen in `pur`. One text at a time. */
export class Speech {
  private mixer: Mixer | null = null;
  private voices: Voices | null = null;
  private takes = new Map<string, Promise<AudioBuffer>>();
  private turn = 0;
  private src: { node: AudioBufferSourceNode; gain: GainNode } | null = null;
  private pen: { words: Word[]; t0: number } | null = null;

  constructor(private root: string, private edition: Edition) {}

  connect(mixer: Mixer): void {
    this.mixer = mixer;
  }

  async use(edition: Edition): Promise<void> {
    this.stop();
    this.edition = edition;
    if (edition !== 'plus' || this.voices) return;
    // Without this folder the game is simply `pur`; servers for development answer with the start page then.
    const r = await fetch(`${this.root}plus/stimme/index.json`).catch(() => null);
    this.voices = r?.ok && !r.headers.get('content-type')?.includes('html') ? ((await r.json()) as Voices) : {};
  }

  can(id: string): boolean {
    // While the list is on its way: probably.
    if (this.edition === 'plus') return this.voices === null || id in this.voices;
    return textOf(id) !== '';
  }

  /** Fetches a recording that will probably be needed soon. */
  expect(id: string): void {
    if (this.edition === 'plus' && this.voices && id in this.voices) this.take(id).catch(() => undefined);
  }
  private take(id: string): Promise<AudioBuffer> {
    let p = this.takes.get(id);
    if (!p) {
      p = fetchAudio(`${this.root}plus/stimme/${id}.webm`);
      p.catch(() => this.takes.delete(id));
      this.takes.set(id, p);
      // The one that is playing and the one that comes next.
      if (this.takes.size > 2) this.takes.delete(this.takes.keys().next().value!);
    }
    return p;
  }

  /** Resolves with the length in seconds when it starts; 0 if there is nothing to hear. */
  async speak(id: string): Promise<number> {
    this.stop();
    const { mixer } = this;
    if (!mixer || !this.can(id)) return 0;
    const mine = this.turn;
    if (this.edition === 'pur') {
      const { words, seconds } = penPlan(textOf(id));
      this.pen = { words, t0: mixer.ctx.currentTime + 0.03 };
      return seconds;
    }
    const voice = this.voices?.[id];
    if (!voice) return 0;
    const buffer = await this.take(id);
    if (mine !== this.turn) return 0;
    const { ctx } = mixer;
    const node = ctx.createBufferSource();
    node.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = db(VOICE - voice.l);
    node.connect(gain).connect(mixer.stimme);
    node.start();
    this.src = { node, gain };
    mixer.speech(true);
    node.onended = () => {
      gain.disconnect();
      if (this.src?.node !== node) return;
      this.src = null;
      mixer.speech(false);
    };
    return buffer.duration;
  }

  stop(): void {
    this.turn++;
    const { mixer } = this;
    if (!mixer) return;
    if (this.src) {
      const now = mixer.ctx.currentTime;
      this.src.gain.gain.setTargetAtTime(0, now, 0.04);
      this.src.node.stop(now + 0.3);
      this.src = null;
      mixer.speech(false);
    }
    if (this.pen) mixer.silence('stimme', 0.02);
    this.pen = null;
  }

  /** Once per frame: hands the next words to the mixer just before they are due. */
  frame(): void {
    const { mixer, pen } = this;
    if (!mixer || !pen) return;
    const now = mixer.ctx.currentTime;
    while (pen.words.length && pen.t0 + pen.words[0]!.at < now + 0.12) {
      const w = pen.words.shift()!;
      const at = pen.t0 + w.at;
      // After a hidden tab the rest is not written all at once.
      if (at < now - 0.2) continue;
      const kind = STROKES.reduce((best, s, i) => (Math.abs(s - w.length) < Math.abs(STROKES[best]! - w.length) ? i : best), 0);
      const pan = -0.12 + Math.random() * 0.24;
      mixer.play(`feder_${kind + 1}`, { level: PEN - Math.random() * 3, at, bus: 'stimme', pan, rate: 0.94 + Math.random() * 0.12, tail: Math.max(0.06, w.length * LIFTED) });
      if (w.stop) mixer.play('feder_punkt', { level: PEN - 9 - Math.random() * 3, at: at + w.length + 0.05, bus: 'stimme', pan, rate: 0.95 + Math.random() * 0.1 });
    }
    if (!pen.words.length) this.pen = null;
  }
}
