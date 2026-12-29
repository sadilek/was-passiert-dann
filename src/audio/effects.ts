import { add, qRot, v3 } from '../sim/index.ts';
import type { BodyRef, PartInstance, SimEvent, SimWorld, V3 } from '../sim/index.ts';
import { Impacts, motionDrones, vary } from './impacts.ts';
import type { Sink } from './impacts.ts';
import type { Drone } from './mixer.ts';

/** `at` is audio time, `speed` that of the simulation. */
type EventFn = (e: SimEvent, at: number, s: Sink, w: SimWorld, speed?: number) => void;

const one = (name: string, level: number, o: { rate?: number; vary?: number; wet?: number } = {}): EventFn => (e, at, s) =>
  s.play(name, { level, pos: e.pos, at, rate: (o.rate ?? 1) * vary(o.vary ?? 0.03), ...(o.wet ? { wet: o.wet } : {}) });
const all = (...f: EventFn[]): EventFn => (e, at, s, w, speed) => f.forEach((x) => x(e, at, s, w, speed));
const none: EventFn = () => {};
/** `seconds` of the simulation later. */
const later = (seconds: number, f: EventFn): EventFn => (e, at, s, w, speed = 1) => f(e, at + seconds / speed, s, w, speed);
/** Louder with e.strength in m/s; `level` holds at `ref`. */
const strong = (name: string, level: number, ref: number, max: number, spread = 0.03): EventFn => (e, at, s) =>
  s.play(name, { level: Math.min(max, level + 14 * Math.log10(Math.max(e.strength, 0.02) / ref)), pos: e.pos, at, rate: vary(spread) });

/** When a relay clacked last, in audio time. */
const clacked = new WeakMap<PartInstance, number>();

/**
 * Sound of an event: first `type/partType`, then `type`. `impact` is handled in impacts.ts. Events that say what a state
 * says anyway (a lamp lighting up, a robot waking) sound here, everything lasting is in STATES.
 */
export const EVENTS: Record<string, EventFn> = {
  'trigger': all(one('klack', -23), later(0.03, one('feder', -27))),
  'trigger/aufziehauto': one('auto_start', -23),
  'trigger/boxhandschuh': all(one('klack', -22), one('feder', -20)),
  'trigger/katapult': all(one('klack', -21), one('knarz', -27)),
  'trigger/schere': one('klack', -23),
  'trigger/flaschenzug': one('knarz', -25),
  'trigger/haengegewicht': one('klack', -26, { rate: 0.85 }),
  'trigger/pendelhammer': all(one('klack', -25, { rate: 0.9 }), one('knarz', -28)),

  'trigger/weiche': (e, at, s) => {
    // Heard from the blow which way it goes now: to the right a little lower.
    const right = e.data?.['seite'] === 'rechts';
    s.play('weiche', { level: Math.min(-18, -21 + 5 * Math.log10(Math.max(e.strength, 0.2))), pos: e.pos, at, rate: (right ? 0.92 : 1.03) * vary(0.015) });
  },
  'trigger/blasebalg': one('balg_stoss', -14.5, { wet: 1 }),
  'trigger/giesskanne': one('kanne_kipp', -20),
  'trigger/drehspiegel': one('spiegel_dreh', -22, { vary: 0.01 }),
  'trigger/kuckucksuhr': one('kuckuck_auf', -22),

  'click': one('klack', -25),
  // One that switches itself off clacks twenty times a second: a buzz, not a machine gun.
  'click/relais': (e, at, s, w) => {
    const p = w.parts.get(e.part)!;
    const quick = at - (clacked.get(p) ?? -1) < 0.12;
    clacked.set(p, at);
    one('schaltkasten', quick ? -31 : -20, { rate: p.state['on'] ? 1.04 : 0.93 })(e, at, s, w);
  },
  'click/schalter': one('schalter', -20),
  'click/druckplatte': one('platte', -22),
  'click/fotozelle': one('relais', -28),
  'click/magnet': (e, at, s, w) => one(w.parts.get(e.part)?.state['on'] ? 'magnet_an' : 'magnet_aus', -22)(e, at, s, w),
  'click/toaster': one('toaster_druck', -20),
  'click/wecker': one('schalter', -25, { rate: 1.15 }),

  'signal': (e, at, s, w) => {
    const on = e.data?.['on'] === true;
    one('relais', -30)(e, at, s, w);
    one(on ? 'strom_an' : 'strom_aus', on ? -30 : -31)(e, at + 0.02, s, w);
  },

  'ring': one('glocke', -16),
  'ring/glocke': strong('glocke', -15, 0.7, -12.5, 0.002),
  'ring/wecker': none, // the ringing itself lasts: STATES
  'ring/kuckucksuhr': all(one('kuckuck_tuer', -23), later(0.05, one('kuckuck_ruf', -14, { vary: 0.002, wet: 2 }))),

  'done': none,
  'done/lampe': one('lampe_an', -21),
  'done/grammophon': one('grammophon_start', -25),
  'done/roboter': one('roboter_wach', -16),
  'done/blume': one('blume_auf', -13.5, { vary: 0, wet: 3 }),

  'ignite': one('anzuenden', -24),
  'ignite/streichholz': one('streichholz', -18),
  'ignite/kerze': (e, at, s, w) => (e.data?.['ort'] === 'fuss' ? one('lunte_an', -28) : one('anzuenden', -25, { rate: 1.1 }))(e, at, s, w),
  'ignite/zuendschnur': one('lunte_an', -23),
  'ignite/zuendschnurkurve': one('lunte_an', -23),
  'ignite/kanone': one('lunte_an', -21),
  'ignite/rakete': one('lunte_an', -20),
  'ignite/knallfrosch': one('lunte_an', -23),
  'extinguish': (e, at, s, w) => (e.data?.['nass'] ? one('wasser_zisch', -18, { vary: 0.06 }) : e.data?.['abgebrannt'] ? none : one('ausblasen', -25))(e, at, s, w),

  'explode': all(one('knallfrosch', -11, { wet: 3 }), (_e, at, s) => s.duck(-6, 0.35, at)),
  'pop': one('ballon_platz', -14, { wet: 3 }),
  'launch': one('klack', -22),
  'launch/kanone': all(one('kanone', -9.5, { wet: 4 }), one('wumm', -15), (_e, at, s) => s.duck(-9, 0.7, at)),
  'launch/katapult': one('katapult_wurf', -17),
  'launch/wippe': strong('wippe_wurf', -19, 1.5, -16),
  'launch/toaster': one('toaster_pop', -15),
  'launch/rakete': (e, at, s, w) => {
    const body = w.parts.get(e.part)?.bodies.get('rakete');
    s.play('rakete_start', { level: -11.5, pos: e.pos, at, wet: 2, follow: () => (body?.alive ? body.rb.translation() : null) });
    s.duck(-8, 1.6, at);
  },

  'cut': one('seil_schnitt', -22),
  'cut/ballon': (e, at, s, w) => one(e.data?.['verbrannt'] ? 'lunte_an' : 'seil_schnitt', -25)(e, at, s, w),
  'melt': (e, at, s, w) => (e.data?.['beginnt'] ? one('eis_knack', -25) : one('eis_weg', -20))(e, at, s, w),
  'bounce': strong('federn', -20, 1.5, -15),
  'bounce/trampolin': strong('federn', -19, 1.5, -14),
  'bounce/bande': strong('bande', -21, 0.8, -16),

  'custom': none,
  'custom/korb': (e, at, s) => {
    const n = Number(e.data?.['korb'] ?? 1);
    s.play('korb_fang', { level: -19, pos: e.pos, at, rate: 2 ** (Math.min(n - 1, 7) / 12) });
  },
  // Hit from the wrong side: the lever twitches and falls back on its stop (views/schalter.ts). Wood, not copper: nothing was switched.
  'custom/schalter': later(0.2, one('holz_holz_l', -30, { rate: 1.12 })),
  'custom/aufziehauto': one('auto_aus', -23),
  'custom/klappbruecke': (e, at, s, w) => (e.data?.['ort'] === 'unten' ? all(one('bruecke_zu', -17), one('wumm', -24)) : one('bruecke_auf', -23))(e, at, s, w),
  'custom/paternoster': (e, at, s, w) => one(e.data?.['ort'] === 'auf' ? 'metall_stahl_l' : 'holz_stahl_l', -25)(e, at, s, w),
};

/** What a state keeps sounding. `held` is a scratch pad per part that lives as long as the run. */
type Hum = Omit<Drone, 'key' | 'pos'> & { pos?: V3; key?: string };
type StateFn = (p: PartInstance, held: Record<string, number>, dt: number) => Hum | Hum[] | null;

const num = (p: PartInstance, k: string): number => (typeof p.state[k] === 'number' ? (p.state[k] as number) : 0);
const lift = (p: PartInstance, h: number): V3 => ({ x: p.pos.x, y: p.pos.y + h, z: p.pos.z });
const at = (p: PartInstance, body: string): V3 => {
  const b = p.bodies.get(body);
  return b?.alive ? b.rb.translation() : p.pos;
};
const fuse = (level: number): StateFn => (p) => (p.state['lit'] ? { sound: 'lunte', level, lowpass: 9000 } : null);
const rope: StateFn = (p) => (p.state['brennt'] ? { sound: 'brutzeln', level: -27 } : null);
/** Speed of a state per second, measured from frame to frame. */
const change = (p: PartInstance, k: string, held: Record<string, number>, dt: number): number => {
  const now = num(p, k);
  const v = dt > 0 && held[k] !== undefined ? (now - held[k]!) / dt : 0;
  held[k] = now;
  return v;
};

export const STATES: Record<string, StateFn> = {
  aufziehauto: (p) => (p.state['running'] ? { sound: 'auto_lauf', level: -27, rate: 0.82 + 0.3 * num(p, 'rest'), pos: at(p, 'karosserie') } : null),
  wecker: (p) => {
    if (p.state['klingelt']) return { sound: 'wecker_klingel', level: -19, pos: lift(p, 0.15) };
    return p.state['running'] ? { sound: 'wecker_tick', level: -27, pos: lift(p, 0.08) } : null;
  },
  ventilator: (p) => {
    const s = num(p, 'spin');
    return s > 0.02 ? { sound: 'ventilator', level: -29 + 16 * Math.log10(s), rate: 0.45 + 0.55 * s, pos: lift(p, 0.2) } : null;
  },
  foerderband: (p) => {
    const v = Math.abs(num(p, 'speed'));
    return v > 0.005 ? { sound: 'band_lauf', level: -33 + 10 * Math.log10(Math.min(1, v / 0.3)), rate: 0.5 + 0.5 * Math.min(1.4, v / 0.3) } : null;
  },
  magnet: (p) => (p.state['on'] ? { sound: 'magnet_brumm', level: p.state['haelt'] ? -33 : -35, rate: p.state['haelt'] ? 0.94 : 1 } : null),
  toaster: (p) => (p.state['heating'] ? { sound: 'toaster_heiz', level: -30 } : null),
  lampe: (p) => (p.state['on'] ? { sound: 'lampe_summ', level: -38, pos: lift(p, 0.22) } : null),
  laser: (p) => (p.state['on'] ? { sound: 'laser_summ', level: -36 } : null),
  grammophon: (p) => {
    const t = num(p, 'tempo');
    return t > 0.03 ? { sound: 'grammophon_musik', level: -21 + 12 * Math.log10(t), rate: 0.25 + 0.75 * t, pos: lift(p, 0.3) } : null;
  },
  roboter: (p) => (num(p, 'wach') > 1.8 ? { sound: 'roboter_lauf', level: -31, pos: lift(p, 0.15) } : null),
  kerze: (p) => {
    const w = num(p, 'docht');
    if (p.state['lit']) return { sound: 'flamme', level: -38 + 8 * num(p, 'wind'), rate: 1.25, pos: lift(p, 0.15) };
    return w > 0 && w < 1 ? { sound: 'lunte', level: -31, lowpass: 8000 } : null;
  },
  streichholz: (p) => (p.state['lit'] ? { sound: 'flamme', level: -32, rate: 1.1, pos: lift(p, 0.1) } : null),
  zuendschnur: fuse(-25),
  zuendschnurkurve: fuse(-25),
  kanone: fuse(-22),
  rakete: fuse(-20),
  knallfrosch: (p) => (p.state['lit'] ? { sound: 'lunte', level: -25, rate: 1.12, pos: at(p, 'frosch') } : null),
  haengegewicht: rope,
  pendelhammer: (p, held, dt) => {
    const w = Math.abs(change(p, 'winkel', held, dt));
    const r = rope(p, held, dt) as Hum | null;
    return [...(r ? [r] : []), ...(w > 15 ? [{ sound: 'rolle', key: 'lager', level: Math.min(-33, -40 + w / 40), rate: 0.7, lowpass: 1800, pos: at(p, 'hammer') }] : [])];
  },
  flaschenzug: (p, held, dt) => {
    const v = Math.abs(change(p, 's', held, dt));
    return v > 0.02 ? { sound: 'rolle', level: Math.min(-23, -27 + 10 * Math.log10(v)), rate: 0.75 + 0.2 * Math.min(2, v), pos: lift(p, 0.5) } : null;
  },
  eisblock: (p, held, dt) => (change(p, 'melt', held, dt) > 0 ? { sound: 'eis_schmelz', level: -27 } : null),
  // Filling again: the slower, the softer. Under something too light the board only gives a little and comes back: no breath.
  blasebalg: (p, held, dt) => {
    const v = -change(p, 'druck', held, dt);
    if (held['druck'] === 1) held['leer'] = 1;
    if (held['druck'] === 0) held['leer'] = 0;
    return held['leer'] && v > 0.2 ? { sound: 'balg_atem', level: Math.min(-28, -31 + 10 * Math.log10(v / 1.6)), rate: 0.9 + 0.1 * v, pos: lift(p, 0.06) } : null;
  },
  giesskanne: (p) => (p.state['giesst'] ? { sound: 'wasser_guss', level: -23.5, pos: spot(p) } : null),
  blume: (p, held, dt) => {
    const v = change(p, 'wuchs', held, dt) + 0.6 * change(p, 'bluete', held, dt);
    return v > 0.05 ? { sound: 'blume_blatt', level: -31, rate: 0.85 + 0.3 * num(p, 'wuchs'), pos: lift(p, 0.18) } : null;
  },
  kuckucksuhr: (p) => (p.state['running'] ? { sound: 'kuckuck_tick', level: -26, pos: lift(p, 0.15) } : null),
  klappbruecke: (p, held, dt) => {
    const v = Math.abs(change(p, 'winkel', held, dt));
    return v > 5 ? { sound: 'bruecke_lauf', level: Math.min(-21, -24 + 10 * Math.log10(v / 90)), rate: 0.85 + 0.2 * Math.min(1.5, v / 180), pos: lift(p, 0.05) } : null;
  },
  // The loop is recorded at full speed, one cabin per second.
  paternoster: (p, held, dt) => {
    const v = change(p, 'phase', held, dt);
    return v > 0.05 ? { sound: 'paternoster_lauf', level: Math.min(-28, -29 + 12 * Math.log10(v)), rate: Math.min(1.1, 0.4 + 0.6 * v), pos: lift(p, 0.25) } : null;
  },
  hoerrohr: (p) => {
    const v = num(p, 'pegel');
    return v > 0.03 ? { sound: 'trichter_summ', level: -30 + 14 * Math.log10(v), rate: 0.97 + 0.05 * v, pos: lift(p, 0.12) } : null;
  },
};

/** Where the water of a can lands. */
const spot = (p: PartInstance): V3 => {
  const [x, y, z] = p.state['fleck'] as number[];
  return add(p.pos, qRot(p.rot, v3(x, y, z)));
};

/** States that make a sound when they turn true during the run (parts that start switched on stay quiet). */
export const EDGES: Record<string, { state: string; on: [string, number]; off?: [string, number] }> = {
  lampe: { state: 'on', on: ['relais', -30], off: ['schalter', -30] },
  laser: { state: 'on', on: ['laser_an', -24], off: ['strom_aus', -29] },
  ventilator: { state: 'on', on: ['schalter', -28], off: ['schalter', -30] },
  foerderband: { state: 'on', on: ['relais', -27], off: ['relais', -29] },
  fotozelle: { state: 'hell', on: ['relais', -40] },
};

/** All sounds of the machine: feed it events and one call per frame. Knows nothing about Web Audio. */
export class Effects {
  private impacts: Impacts;
  private edge = new Map<string, boolean>();
  private held = new Map<string, Record<string, number>>();
  private nextCrack = 0;
  private seesaw = new Map<string, number>();
  private lost = new Map<BodyRef, number>();
  private pouring = new Set<string>();

  constructor(private sink: Sink) {
    this.impacts = new Impacts(sink);
  }

  /** The world was rebuilt. */
  reset(w: SimWorld): void {
    this.impacts.reset();
    this.edge.clear();
    this.held.clear();
    this.seesaw.clear();
    this.lost.clear();
    this.pouring.clear();
    this.nextCrack = 0;
    for (const p of w.parts.values()) {
      const e = EDGES[p.def.id];
      if (e) this.edge.set(p.id, p.state[e.state] === true);
    }
  }

  event(e: SimEvent, w: SimWorld, at: number, speed = 1): void {
    if (e.type === 'impact') this.impacts.hit(e, w, at);
    else (EVENTS[`${e.type}/${e.partType}`] ?? EVENTS[e.type] ?? none)(e, at, this.sink, w, speed);
  }

  /** `dt` = simulated seconds since the last call. Returns everything that sounds continuously right now. */
  frame(w: SimWorld, dt: number, at: number): Drone[] {
    const out: Drone[] = [];
    if (dt > 0) this.impacts.topple(w, at);
    for (const p of w.parts.values()) {
      const id = p.def.id;
      const e = EDGES[id];
      if (e) {
        const now = p.state[e.state] === true;
        if (now !== this.edge.get(p.id)) {
          const s = now ? e.on : e.off;
          if (s) this.sink.play(s[0], { level: s[1], pos: p.pos, at, rate: vary(0.03) });
          this.edge.set(p.id, now);
        }
      }
      const f = STATES[id];
      if (f) {
        let held = this.held.get(p.id);
        if (!held) this.held.set(p.id, (held = {}));
        const r = f(p, held, dt);
        for (const h of Array.isArray(r) ? r : r ? [r] : []) out.push({ ...h, key: h.key ? `${p.id}/${h.key}` : p.id, pos: h.pos ?? p.pos });
      }
      if (id === 'wippe') this.creak(p, at);
      if (id === 'giesskanne') this.drip(p, at);
      if (id === 'eisblock' && num(p, 'melt') > 0.05 && !p.state['done'] && w.time > this.nextCrack && out.some((d) => d.key === p.id)) {
        if (this.nextCrack > 0) this.sink.play('eis_knack', { level: -30, pos: lift(p, 0.05), at, rate: vary(0.12) });
        this.nextCrack = w.time + 0.5 + Math.random() * 0.9;
      }
    }
    // Something is being heated and has not caught fire yet: a hint that waiting pays off.
    for (const g of w.ignitables) {
      if (g.exposure > 0.05 && g.exposure > g.time * 0.1 && g.active()) {
        out.push({ key: `${g.part.id}/heiss`, sound: 'brutzeln', level: -36 + 8 * Math.min(1, g.exposure / g.time), pos: g.pos() });
      }
    }
    out.push(...motionDrones(w, this.lost, dt));
    return loudestPerKey(out);
  }

  /** The can is empty: the last drops, further and further apart. */
  private drip(p: PartInstance, at: number): void {
    if (p.state['giesst']) this.pouring.add(p.id);
    else if (this.pouring.delete(p.id)) {
      let t = 0.1;
      for (let i = 0; i < 6; i++) {
        this.sink.play('wasser_tropfen', { level: -25 - 1.2 * i, pos: spot(p), at: at + t, rate: vary(0.08) });
        t += 0.13 * 1.55 ** i * vary(0.2);
      }
    }
  }

  /** The seesaw creaks when it starts to tip. */
  private creak(p: PartInstance, at: number): void {
    const now = num(p, 'winkel');
    const before = this.seesaw.get(p.id) ?? now;
    if (Math.abs(now - before) > 0.25) {
      if (Math.sign(now - before) !== 0) this.sink.play('knarz', { level: -29, pos: lift(p, 0.08), at, rate: vary(0.08) });
      this.seesaw.set(p.id, now > 0 ? 1 : -1);
    } else if (!this.seesaw.has(p.id)) this.seesaw.set(p.id, now);
  }
}

/** Ten smouldering points of one rope are still one sound. */
function loudestPerKey(list: Drone[]): Drone[] {
  const best = new Map<string, Drone>();
  for (const d of list) {
    const k = `${d.key}/${d.sound}`;
    const o = best.get(k);
    if (!o || d.level > o.level) best.set(k, d);
  }
  return [...best.values()];
}

/** Is there a gramophone playing? Then it is the music. */
export const recordPlaying = (w: SimWorld): boolean => [...w.parts.values()].some((p) => p.def.id === 'grammophon' && p.state['done'] === true);
