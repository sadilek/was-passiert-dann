import type { Params, Placement, WorldId } from '../sim/index.ts';

/**
 * Everything the player keeps, in localStorage under KEY. Bump VERSION and add a step to MIGRATE when it changes.
 *
 * Versions before the second notebook throw away every level above 20 when they read this and then write back the rest.
 * An installed game may well be opened once more in such a version, so that nothing of the second notebook may be in
 * there: it has a place of its own (KEY2) that they do not know, and KEY keeps exactly the form they expect. Before the
 * second notebook writes anything for the first time, KEY is copied as it is to `<KEY>.sicherung`.
 */
const KEY = 'was-passiert-dann';
const VERSION = 2;
/** Progress in the levels from 21 on, see Band2. */
const KEY2 = `${KEY}.band2`;
const BACKUP = `${KEY}.sicherung`;
/** Last level of the first notebook, see progress.ts. */
const LAST = 20;
const MIGRATE: Record<number, (d: Record<string, unknown>) => Record<string, unknown>> = {
  // Until then "off" was the factory setting and was stored without anybody having chosen it.
  1: (d) => ({ ...d, settings: { ...obj(d['settings']), ...(obj(d['settings'])['aloud'] === false ? { aloud: null } : {}) } }),
};

export type QualitySetting = 'niedrig' | 'mittel' | 'hoch' | 'ultra';
export type VolumeKind = 'musik' | 'effekte' | 'raum' | 'stimme';
export const WORLD_IDS: WorldId[] = ['werkstatt', 'dachboden', 'kueche', 'labor', 'sternwarte'];

export interface Settings {
  quality: QualitySetting;
  volume: Record<VolumeKind, number>;
  /** 'system' follows prefers-reduced-motion. */
  motion: 'system' | 'an' | 'reduziert';
  captions: boolean;
  /** Read goals, hints and diary aloud without being asked. null: nobody has chosen yet, see Save.aloud. */
  aloud: boolean | null;
  follow: boolean;
}
export interface LevelRecord {
  solved: boolean;
  noHint: boolean;
  par: boolean;
  bestTime?: number;
  bestParts?: number;
  /** Hints opened since the table was last started from scratch. */
  hints: number;
  /** Runs since then. Missing if the table is from before they were counted. */
  runs?: number;
  /** Current layout, restored when the level is opened again. */
  table: Draft[];
  /** Layout of the last success; the title screen replays it. */
  solution?: Draft[];
}
type Draft = Omit<Placement, 'id'>;
export interface Machine { id: string; name: string; world: WorldId; parts: Draft[]; /** Date.now(), or 0 if nobody knows any more. */ saved: number }
export interface SaveData {
  version: number;
  /** The level the player is at, in either notebook. */
  current: number;
  levels: Record<number, LevelRecord>;
  machines: Machine[];
  sandbox: { world: WorldId; parts: Draft[] };
  settings: Settings;
  /** One-time things the player has already seen (tutorial steps, world letters). */
  seen: string[];
}

export const emptyRecord = (): LevelRecord => ({ solved: false, noHint: false, par: false, hints: 0, table: [] });
const defaults = (): SaveData => ({
  version: VERSION, current: 1, levels: {}, machines: [], sandbox: { world: 'werkstatt', parts: [] }, seen: [],
  settings: { quality: 'hoch', volume: { musik: 0.6, effekte: 0.9, raum: 0.6, stimme: 0.9 }, motion: 'system', captions: false, aloud: null, follow: true },
});

// ---------------------------------------------------------------- tolerant parsing: anything odd falls back field by field

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const num = (v: unknown, d: number, lo = -1e9, hi = 1e9): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d;
/** Milliseconds since 1970. They used to be cut to 1e9 (12 January 1970) on loading: no date is better than that one. */
const date = (v: unknown): number => {
  const t = num(v, 0, 0, 8.64e15);
  return t > 1e12 ? t : 0;
};
const pick = <T extends string>(v: unknown, all: readonly T[], d: T): T => (all.includes(v as T) ? (v as T) : d);
const bool = (v: unknown, d = false): boolean => (typeof v === 'boolean' ? v : d);

function record(raw: unknown): LevelRecord {
  const r = obj(raw);
  const solved = bool(r['solved']);
  return {
    solved, noHint: solved && bool(r['noHint']), par: solved && bool(r['par']), hints: Math.round(num(r['hints'], 0, 0, 99)),
    table: cleanParts(r['table']),
    ...(typeof r['runs'] === 'number' ? { runs: Math.round(num(r['runs'], 0, 0, 9999)) } : {}),
    ...(typeof r['bestTime'] === 'number' ? { bestTime: num(r['bestTime'], 0, 0) } : {}),
    ...(typeof r['bestParts'] === 'number' ? { bestParts: num(r['bestParts'], 0, 0) } : {}),
    ...(Array.isArray(r['solution']) ? { solution: cleanParts(r['solution']) } : {}),
  };
}
/** Records of the levels in this range; anything else in there is left out. */
function records(v: unknown, from: number, to: number): Record<number, LevelRecord> {
  const out: Record<number, LevelRecord> = {};
  for (const [k, raw] of Object.entries(obj(v))) {
    const n = Number(k);
    if (Number.isInteger(n) && n >= from && n <= to) out[n] = record(raw);
  }
  return out;
}
const strings = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string'))].slice(0, 5000) : []);

/** Placements from an untrusted source (storage, link). Part ids and positions are validated later by the session. */
export function cleanParts(v: unknown, limit = 400): Draft[] {
  if (!Array.isArray(v)) return [];
  const out: Draft[] = [];
  for (const raw of v.slice(0, limit)) {
    const p = obj(raw);
    if (typeof p['part'] !== 'string' || ![p['x'], p['y'], p['z']].every((n) => typeof n === 'number' && Number.isFinite(n))) continue;
    const params: Params = {};
    for (const [k, x] of Object.entries(obj(p['params']))) {
      if (typeof x === 'string' || typeof x === 'boolean' || (typeof x === 'number' && Number.isFinite(x))) params[k] = x;
    }
    out.push({
      part: p['part'], x: p['x'] as number, y: p['y'] as number, z: p['z'] as number, yaw: num(p['yaw'], 0),
      ...(Object.keys(params).length ? { params } : {}),
    });
  }
  return out;
}

export function parseSave(text: string | null): SaveData {
  const out = defaults();
  if (!text) return out;
  let d = obj(JSON.parse(text));
  for (let v = num(d['version'], 0); v < VERSION; v++) d = MIGRATE[v]?.(d) ?? d;
  out.current = Math.round(num(d['current'], 1, 1, LAST));
  out.levels = records(d['levels'], 1, LAST);
  if (Array.isArray(d['machines'])) {
    for (const raw of d['machines'].slice(0, 200)) {
      const m = obj(raw);
      out.machines.push({
        id: typeof m['id'] === 'string' ? m['id'] : `m${out.machines.length}`,
        name: typeof m['name'] === 'string' && m['name'].trim() ? m['name'].slice(0, 60) : 'Ohne Namen',
        world: pick(m['world'], WORLD_IDS, 'werkstatt'), parts: cleanParts(m['parts']), saved: date(m['saved']),
      });
    }
  }
  const box = obj(d['sandbox']);
  out.sandbox = { world: pick(box['world'], WORLD_IDS, 'werkstatt'), parts: cleanParts(box['parts']) };
  const s = obj(d['settings']);
  const v = obj(s['volume']);
  const def = out.settings;
  out.settings = {
    quality: pick(s['quality'], ['niedrig', 'mittel', 'hoch', 'ultra'], def.quality),
    volume: {
      musik: num(v['musik'], def.volume.musik, 0, 1), effekte: num(v['effekte'], def.volume.effekte, 0, 1),
      raum: num(v['raum'], def.volume.raum, 0, 1), stimme: num(v['stimme'], def.volume.stimme, 0, 1),
    },
    motion: pick(s['motion'], ['system', 'an', 'reduziert'], def.motion),
    captions: bool(s['captions'], def.captions), aloud: typeof s['aloud'] === 'boolean' ? s['aloud'] : null, follow: bool(s['follow'], def.follow),
  };
  out.seen = strings(d['seen']);
  return out;
}

/** What is stored under KEY2. */
interface Band2 {
  version: 1;
  /** 0: the player is at a level of the first notebook. */
  current: number;
  /** Also those of stages this version does not have (yet): they are kept, not judged. */
  levels: Record<number, LevelRecord>;
  /** All of it: older versions cut the list under KEY after 200 entries. */
  seen: string[];
}
export function parseBand2(text: string | null): Band2 {
  const d = text ? obj(JSON.parse(text)) : {};
  const current = Math.round(num(d['current'], 0, 0, 999));
  return { version: 1, current: current > LAST ? current : 0, levels: records(d['levels'], LAST + 1, 999), seen: strings(d['seen']) };
}
/** The two texts to be stored. */
export function split(d: SaveData): { main: string; band2: string } {
  const own = Object.entries(d.levels), later = (k: string) => Number(k) > LAST;
  const band2: Band2 = { version: 1, current: d.current > LAST ? d.current : 0, levels: Object.fromEntries(own.filter(([k]) => later(k))), seen: d.seen };
  return {
    main: JSON.stringify({ ...d, current: Math.min(d.current, LAST), levels: Object.fromEntries(own.filter(([k]) => !later(k))) }),
    band2: JSON.stringify(band2),
  };
}

export class Save {
  data: SaveData;
  /** True if a stored game existed but could not be read; it is kept under `<key>.defekt`. */
  damaged = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private store: Storage | null = null;
  /** What is stored right now, so that only what has changed is written. */
  private stored = new Map<string, string | null>();

  constructor(store?: Storage) {
    try {
      this.store = store ?? localStorage;
      for (const k of [KEY, KEY2, BACKUP]) this.stored.set(k, this.store.getItem(k));
    } catch {
      this.store = null; // private window or blocked storage: play without saving
      this.stored.clear();
    }
    this.data = this.read(KEY, parseSave) ?? this.rescue() ?? defaults();
    const more = this.read(KEY2, parseBand2);
    if (!more) return;
    this.data.current = more.current || this.data.current;
    Object.assign(this.data.levels, more.levels);
    this.data.seen = [...new Set([...this.data.seen, ...more.seen])];
  }

  /** null: there is something, but it cannot be read. It is kept under `<key>.defekt`. */
  private read<T>(key: string, parse: (text: string | null) => T): T | null {
    const text = this.stored.get(key) ?? null;
    try {
      return parse(text);
    } catch {
      this.damaged = true;
      this.write(`${key}.defekt`, text ?? '');
      return null;
    }
  }
  /** Better a little too old than nothing at all. */
  private rescue(): SaveData | null {
    try {
      const text = this.stored.get(BACKUP);
      return text ? parseSave(text) : null;
    } catch {
      return null;
    }
  }

  get available(): boolean {
    return this.store !== null;
  }

  /** Factory setting of `aloud`: on where Adele's own voice is. Set by the interface. */
  aloudByDefault: () => boolean = () => false;
  get aloud(): boolean {
    return this.data.settings.aloud ?? this.aloudByDefault();
  }

  level(n: number): LevelRecord {
    return (this.data.levels[n] ??= emptyRecord());
  }

  /** Marks a one-time thing as seen; returns true the first time. */
  once(key: string): boolean {
    if (this.data.seen.includes(key)) return false;
    this.data.seen.push(key);
    this.touch();
    return true;
  }

  /** Saves soon; call after every change. */
  touch(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 250);
  }
  flush(): void {
    clearTimeout(this.timer);
    const { main, band2 } = split(this.data);
    const before = this.stored.get(KEY);
    if (before && !this.damaged && this.stored.get(KEY2) == null && this.stored.get(BACKUP) == null) this.write(BACKUP, before);
    this.write(KEY, main);
    this.write(KEY2, band2);
  }

  /** Deletes progress and machines; settings stay. */
  erase(): void {
    this.data = { ...defaults(), settings: this.data.settings };
    this.flush();
  }

  private write(key: string, text: string): void {
    if (this.stored.get(key) === text) return;
    try {
      this.store?.setItem(key, text);
      this.stored.set(key, text);
    } catch {
      // Storage full or forbidden: the game goes on, only without saving. The copy must not be what fills it.
      if (key === BACKUP || !this.stored.get(BACKUP)) return;
      this.write(BACKUP, '');
      if (!this.stored.get(BACKUP)) this.write(key, text);
    }
  }
}
