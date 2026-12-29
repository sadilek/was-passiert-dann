/**
 * Sound files of both editions (docs/VARIANTEN.md, docs/TON-NOTIZEN.md). Each edition has a folder with a `klang.json`
 * (written by pipeline/audio/build.py) that lists every sound with its loudness. `pur` is complete; whatever `plus` does
 * not have comes from `pur`, sound by sound and piece by piece.
 */
export type Edition = 'pur' | 'plus';

interface SoundMeta {
  /** Pack file inside the folder of the edition. */
  f: string;
  /** Per variant: byte offset, byte length, seconds, loudness of the loudest 200 ms in LUFS. */
  v: [number, number, number, number][];
  /** Loops only: start of the loop in the file; it is as long as the variant says. */
  loop?: number;
}
/** `bau` always plays; in a run `puls` and `spannung` join in, `lauf` takes its place. `mix`: pieces with one layer. */
export type Stem = 'bau' | 'lauf' | 'puls' | 'spannung' | 'mix';
export interface MusicMeta {
  /** Seconds. */
  beat: number;
  bar: number;
  length: number;
  /** After the last segment comes the first again. */
  loop: boolean;
  /** Where the segments begin, in samples at 48 kHz (in the evening not whole ones), and the end of the last one. The same for all layers. */
  cuts: number[];
  /** Seconds of the preceding segment that every segment has in front. */
  margin: number;
  /** File, and where the segments begin in it (bytes, and the end). */
  stems: Partial<Record<Stem, { f: string; s: number[] }>>;
  /** Seconds of the cross-fade between `bau` and `lauf`; default one bar. */
  wechsel?: number;
  /** Pieces of a stage: the room whose endings follow, and which plays while the file is missing. */
  raum?: string;
}
export interface KlangMeta {
  rate: number;
  sounds: Record<string, SoundMeta>;
  music: Record<string, MusicMeta>;
  /** Mix of this edition: dB per volume group, and per sound id (`domino*` for all that begin like this). */
  bus?: Partial<Record<'musik' | 'effekte' | 'raum' | 'stimme', number>>;
  pegel?: Record<string, number>;
}
export interface Sample {
  buffer: AudioBuffer;
  lufs: number;
  loop?: [number, number];
}
/** A piece of music, loaded but still encoded except for its first seconds. */
export interface Piece {
  meta: MusicMeta;
  /** The edition it really comes from. */
  from: Edition;
  /** The first segment of every layer, always at hand. */
  first: Map<Stem, AudioBuffer>;
  decode(segment: number): Promise<Map<Stem, AudioBuffer>>;
}

/** Appended to the name of a piece: the same room in the evening. Stages 6 to 10 visit the rooms a second time. */
export const EVENING = '/abend';
/** A semitone lower, and slower by as much: the samples are played as if they had been recorded at this rate. */
const LATE_RATE = Math.round(48000 * 2 ** (-1 / 12));

/** In the evening a loop starts with its second half. */
const turned = (m: MusicMeta): number => (m.loop ? (m.cuts.length - 1) >> 1 : 0);
function lateMeta(m: MusicMeta): MusicMeta {
  const slow = 48000 / LATE_RATE;
  const end = m.cuts.at(-1)!;
  const k = turned(m);
  const cuts = [...m.cuts.slice(k), ...m.cuts.slice(1, k + 1).map((c) => c + end)].map((c) => (c - m.cuts[k]!) * slow);
  return { ...m, cuts, beat: m.beat * slow, bar: m.bar * slow, length: m.length * slow, margin: m.margin * slow, ...(m.wechsel ? { wechsel: m.wechsel * slow } : {}) };
}
function late(b: AudioBuffer): AudioBuffer {
  const r = new AudioBuffer({ length: b.length, numberOfChannels: b.numberOfChannels, sampleRate: LATE_RATE });
  for (let c = 0; c < b.numberOfChannels; c++) r.copyToChannel(b.getChannelData(c), c);
  return r;
}

const PACK_FIRST = ['ui_', 'domino', 'holz_', 'roll_', 'hall_'];

export async function fetchAudio(url: string, decoder: BaseAudioContext = new OfflineAudioContext(1, 1, 48000)): Promise<AudioBuffer> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return decoder.decodeAudioData(await r.arrayBuffer());
}

/** Decoders drop the first samples of a file (Chrome 24 of them), and with them the clean start of a blow: it would click. */
function easeIn(b: AudioBuffer, seconds = 0.0005): AudioBuffer {
  const n = Math.min(b.length, Math.round(seconds * b.sampleRate));
  for (let c = 0; c < b.numberOfChannels; c++) {
    const x = b.getChannelData(c);
    for (let i = 0; i < n; i++) x[i]! *= 0.5 - 0.5 * Math.cos((Math.PI * i) / n);
  }
  return b;
}

/** The folder of one edition. */
class Shelf {
  readonly samples = new Map<string, Sample[]>();
  private packs = new Map<string, Promise<ArrayBuffer>>();
  private levels: [RegExp, number][];

  constructor(readonly edition: Edition, readonly base: string, readonly meta: KlangMeta) {
    this.levels = Object.entries(meta.pegel ?? {}).map(([p, v]) => [new RegExp(`^${p.split('*').map((s) => s.replace(/\W/g, '\\$&')).join('.*')}$`), v]);
  }

  /** null if the folder does not exist. Development servers answer a missing file with the start page. */
  static async open(edition: Edition, root: string): Promise<Shelf | null> {
    const base = `${root}${edition}/`;
    const r = await fetch(`${base}klang.json`);
    if (!r.ok || r.headers.get('content-type')?.includes('html')) return null;
    const meta = (await r.json()) as KlangMeta;
    // Written before music came in segments: useless until it is built again.
    for (const [n, m] of Object.entries(meta.music)) if (!m.cuts) delete meta.music[n];
    return new Shelf(edition, base, meta);
  }

  gain(name: string): number {
    return this.levels.reduce((s, [p, v]) => (p.test(name) ? s + v : s), 0);
  }

  pack(file: string): Promise<ArrayBuffer> {
    let p = this.packs.get(file);
    if (!p) {
      p = fetch(this.base + file).then((r) => {
        if (!r.ok) throw new Error(`${this.edition}/${file}: ${r.status}`);
        return r.arrayBuffer();
      });
      p.catch(() => this.packs.delete(file));
      this.packs.set(file, p);
    }
    return p;
  }
}

export class Bank {
  private plus: Promise<Shelf | null> | null = null;
  /** Where to look, in this order. */
  private order: Shelf[];
  private shelves: Set<Shelf>;
  private turn = 0;
  private pieces = new Map<string, Promise<Piece>>();
  private decoder: BaseAudioContext;
  private packDecoder: (file: string) => BaseAudioContext;
  private retry = 0;
  /** Everything ever asked for and not forgotten, so that a change of edition can fetch its counterpart. */
  private wanted = new Map<string, Set<string>>();

  private constructor(private root: string, private pur: Shelf, saving: boolean) {
    this.order = [pur];
    this.shelves = new Set(this.order);
    // Decoding works without a user gesture this way.
    this.decoder = new OfflineAudioContext(1, 1, pur.meta.rate);
    // Fewer samples need less memory: 16 kHz of bandwidth are enough for effects, 12 kHz for the room far behind them.
    const [effects, room] = saving ? [new OfflineAudioContext(1, 1, 32000), new OfflineAudioContext(1, 1, 24000)] : [this.decoder, this.decoder];
    this.packDecoder = (file) => (file === 'raum.pak' ? room : effects);
  }

  /** `root` is the folder that contains `pur/` and perhaps `plus/`; `saving`: keep effects and room at lower sample rates (tablet). */
  static async open(root: string, edition: Edition = 'pur', saving = false): Promise<Bank> {
    const pur = await Shelf.open('pur', root);
    if (!pur) throw new Error('audio/pur/klang.json fehlt');
    const b = new Bank(root, pur, saving);
    if (edition === 'plus') await b.use('plus');
    return b;
  }

  /**
   * Changes the edition. Resolves when its directory is known; `sounds` once the counterparts of everything loaded so far
   * are decoded (until then the old ones play), or null if both editions sound alike. null if another change came in between.
   */
  async use(edition: Edition): Promise<{ sounds: Promise<unknown> | null } | null> {
    const turn = ++this.turn;
    if (edition === 'plus') this.plus ??= Shelf.open('plus', this.root).catch(() => null);
    const plus = edition === 'plus' ? await this.plus : null;
    if (turn !== this.turn) return null;
    this.order = plus ? [plus, this.pur] : [this.pur];
    if (plus) this.shelves.add(plus);
    const other = plus ?? (await this.plus);
    if (turn !== this.turn) return null;
    if (!Object.keys(other?.meta.sounds ?? {}).length) return { sounds: null };
    const load = async () => {
      await Promise.all([...this.wanted].map(([file, names]) => this.load(file, [...names])));
      // Only one edition stays in memory.
      if (turn === this.turn) for (const s of this.shelves) for (const n of s.samples.keys()) if (this.owner(n) !== s) s.samples.delete(n);
    };
    return { sounds: load() };
  }

  get rate(): number {
    return this.pur.meta.rate;
  }
  /** Mix correction of the current edition in dB. */
  bus(kind: 'musik' | 'effekte' | 'raum' | 'stimme'): number {
    return this.order[0]!.meta.bus?.[kind] ?? 0;
  }
  has(name: string): boolean {
    return this.owner(name) !== undefined;
  }
  private owner(name: string): Shelf | undefined {
    return this.order.find((s) => name in s.meta.sounds);
  }

  files(): string[] {
    return [...new Set(Object.values(this.pur.meta.sounds).map((s) => s.f))];
  }
  /** All sounds of a pack. */
  names(file: string): string[] {
    return Object.keys(this.pur.meta.sounds).filter((n) => this.pur.meta.sounds[n]!.f === file);
  }
  /** Those of them that are decoded or about to be. */
  kept(file: string): string[] {
    return [...(this.wanted.get(file) ?? [])];
  }

  /** Variant n (counted round, the editions may have different numbers) or any; undefined while it is still loading. What nobody has loaded is on its way from now on. */
  get(name: string, variant?: number): Sample | undefined {
    // Right after a change the other edition helps out.
    const all = [...this.order, ...this.shelves].find((s) => s.samples.has(name))?.samples.get(name);
    if (!all?.length) {
      const file = this.pur.meta.sounds[name]?.f;
      if (file && !this.wanted.get(file)?.has(name) && !(performance.now() < this.retry)) {
        // This is asked every frame; without a connection once in a while is enough.
        this.load(file, [name]).catch(() => (this.retry = performance.now() + 5000));
      }
      return undefined;
    }
    const s = all[variant === undefined ? Math.floor(Math.random() * all.length) : variant % all.length]!;
    const more = this.order[0]!.gain(name);
    return more ? { ...s, lufs: s.lufs - more } : s;
  }

  /** Decodes all sounds of a pack, or only the given ones, each from the edition that provides it. */
  async load(file: string, only?: string[]): Promise<void> {
    const all = only ?? this.names(file);
    const wanted = this.wanted.get(file) ?? new Set();
    this.wanted.set(file, wanted);
    for (const n of all) wanted.add(n);
    const rank = (n: string) => {
      const i = PACK_FIRST.findIndex((p) => n.startsWith(p));
      return i < 0 ? PACK_FIRST.length : i;
    };
    const names = [...all].sort((a, b) => rank(a) - rank(b));
    const work = Promise.all(this.order.map(async (shelf) => {
      const mine = names.filter((n) => this.owner(n) === shelf && !shelf.samples.has(n));
      if (!mine.length) return;
      // A few at a time, so that the main thread stays free while the title is showing.
      for (let i = 0; i < mine.length; i += 12) {
        await Promise.all(mine.slice(i, i + 12).map(async (n) => {
          const m = shelf.meta.sounds[n]!;
          const data = await shelf.pack(m.f);
          const variants = await Promise.all(m.v.map(async ([at, bytes, seconds, lufs]) => {
            const buffer = await this.packDecoder(file).decodeAudioData(data.slice(at, at + bytes));
            return m.loop ? { buffer, lufs, loop: [m.loop, m.loop + seconds] as [number, number] } : { buffer: easeIn(buffer), lufs };
          }));
          // Forgotten meanwhile?
          if (wanted.has(n)) shelf.samples.set(n, variants);
        }));
      }
    }));
    await work.catch((e) => {
      // So that the next one who needs them tries again.
      for (const n of all) if (![...this.shelves].some((s) => s.samples.has(n))) wanted.delete(n);
      throw e;
    });
  }
  /** Drops decoded sounds. What is playing plays on. */
  forget(names: string[]): void {
    for (const n of names) {
      for (const w of this.wanted.values()) w.delete(n);
      for (const s of this.shelves) s.samples.delete(n);
    }
  }

  /** What is known about a piece without loading it. */
  piece(name: string): { meta: MusicMeta; from: Edition } | undefined {
    const base = name.replace(EVENING, '');
    const s = this.order.find((x) => base in x.meta.music);
    const meta = s?.meta.music[base];
    return meta && { meta: base === name ? meta : lateMeta(meta), from: s!.edition };
  }

  /** Loads a piece. Keeps those in `keep` and drops all others. */
  music(name: string, keep: string[] = []): Promise<Piece> {
    const known = this.piece(name);
    if (!known) return Promise.reject(new Error(`Musik ${name} fehlt`));
    const { meta, from } = known;
    const id = `${from}/${name}`;
    const kept = new Set([name, ...keep].map((k) => `${this.piece(k)?.from}/${k}`));
    for (const k of this.pieces.keys()) if (!kept.has(k)) this.pieces.delete(k);
    let p = this.pieces.get(id);
    if (!p) {
      const { base } = this.order.find((s) => s.edition === from)!;
      p = (async () => {
        const files = await Promise.all((Object.entries(meta.stems) as [Stem, { f: string; s: number[] }][]).map(async ([stem, { f, s }]) => {
          const r = await fetch(base + f);
          if (!r.ok) throw new Error(`${from}/${f}: ${r.status}`);
          return [stem, await r.arrayBuffer(), s] as const;
        }));
        const evening = name.endsWith(EVENING);
        const n = meta.cuts.length - 1;
        const decode = async (segment: number) => {
          const i = evening ? (segment + turned(meta)) % n : segment;
          return new Map(await Promise.all(files.map(async ([stem, data, s]) => {
            const b = await this.decoder.decodeAudioData(data.slice(s[i], s[i + 1]));
            return [stem, evening ? late(b) : b] as const;
          })));
        };
        return { meta, from, decode, first: await decode(0) };
      })();
      p.catch(() => this.pieces.delete(id));
      this.pieces.set(id, p);
    }
    return p;
  }
}
