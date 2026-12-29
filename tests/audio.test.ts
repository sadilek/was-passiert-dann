import { existsSync, readFileSync, statSync, readdirSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { allParts, cardOf, initPhysics, SimWorld } from '../src/sim/index.ts';
import type { LevelDef, Placement } from '../src/sim/index.ts';
import { EDGES, Effects, EVENTS, STATES } from '../src/audio/effects.ts';
import { always, neededBy } from '../src/audio/stock.ts';
import { UI } from '../src/audio/ui.ts';
import type { Bank, KlangMeta } from '../src/audio/bank.ts';
import { pieceFor } from '../src/audio/stage.ts';
import { penPlan, spokenOf } from '../src/audio/speech.ts';
import { GELIEFERT, LEVELS, undelivered } from '../src/levels/index.ts';
import { ANSAGEN, levelId, STIMMEN } from '../src/ui/texte.ts';

const read = (edition: string) => JSON.parse(readFileSync(`public/audio/${edition}/klang.json`, 'utf8')) as KlangMeta;
const klang = read('pur');
const machines = JSON.parse(readFileSync('pipeline/audio/mix/maschinen.json', 'utf8')) as Record<string, { what: unknown }>;
beforeAll(() => initPhysics());

const effects = Object.keys(klang.sounds).filter((n) => klang.sounds[n]!.f !== 'raum.pak');

/** Events that are silent on purpose: something else sounds at the same moment (see effects.ts). */
const SILENT = new Set(['done/glocke', 'done/korb', 'done/kuckucksuhr', 'done/rakete', 'done/wecker', 'ring/wecker', 'extinguish/zuendschnur', 'extinguish/zuendschnurkurve']);

describe('Ton', () => {
  it('pur ist vollständig: jede Datei und jeder Klang der Tabellen ist vorhanden, höchstens 25 MB', () => {
    for (const s of Object.values(klang.sounds)) expect(existsSync(`public/audio/pur/${s.f}`)).toBe(true);
    for (const m of Object.values(klang.music)) for (const { f } of Object.values(m.stems)) expect(existsSync(`public/audio/pur/${f}`), f).toBe(true);
    for (const s of ['feder_1', 'feder_2', 'feder_3', 'feder_4', 'feder_punkt']) expect(klang.sounds).toHaveProperty(s);
    for (const w of ['werkstatt', 'dachboden', 'kueche', 'labor', 'sternwarte']) {
      expect(Object.keys(klang.music[w]!.stems).sort()).toEqual(['bau', 'puls', 'spannung']);
      expect(klang.music[`erfolg-${w}`]).toBeDefined();
      expect(klang.sounds[`bett_${w}`]).toBeDefined();
      expect(klang.sounds[`hall_${w}`]).toBeDefined();
    }
    expect(klang.music['titel'] && klang.music['abspann']).toBeTruthy();
    for (const [sound] of Object.values(UI).flat()) expect(klang.sounds, sound).toHaveProperty(sound);
    for (const e of Object.values(EDGES)) for (const s of [e.on, e.off]) if (s) expect(klang.sounds, s[0]).toHaveProperty(s[0]);
    const size = (d: string): number => readdirSync(d, { withFileTypes: true }).reduce((n, f) => n + (f.isDirectory() ? size(`${d}/${f.name}`) : statSync(`${d}/${f.name}`).size), 0);
    expect(size('public/audio/pur')).toBeLessThan(25 * 1024 * 1024);
    expect(size('public/audio')).toBeLessThan(100 * 1024 * 1024);
  });

  it.runIf(existsSync('public/audio/plus/klang.json'))('plus nennt nur Klänge und Stücke aus pur und Reisestücke, jede Datei ist da', () => {
    const plus = read('plus');
    for (const [n, s] of Object.entries(plus.sounds)) {
      expect(klang.sounds, n).toHaveProperty(n);
      expect(Boolean(s.loop), n).toBe(Boolean(klang.sounds[n]!.loop));
      expect(existsSync(`public/audio/plus/${s.f}`)).toBe(true);
    }
    for (const [n, m] of Object.entries(plus.music)) {
      // Only `plus` has pieces for the stages of the second notebook; the endings are those of their room.
      const room = klang.music[m.raum ?? n];
      expect(room, n).toBeDefined();
      expect(Boolean(m.raum), n).toBe(/^reise-(0[1-9]|10)$/.test(n));
      expect(Boolean(m.loop), n).toBe(Boolean(room!.loop));
      if (m.raum) expect(Object.values(m.stems).reduce((sum, { s }) => sum + s.at(-1)!, 0), n).toBeLessThan(2.5e6);
      expect(Object.keys(m.stems).some((k) => k === 'bau' || k === 'mix'), n).toBe(true);
      for (const { f, s } of Object.values(m.stems)) {
        expect(statSync(`public/audio/plus/${f}`).size, f).toBe(s.at(-1));
        expect(s.length, f).toBe(m.cuts.length);
      }
    }
  });

  it.runIf(existsSync('public/audio/plus/stimme/index.json'))('jede Aufnahme in plus gehört zu einem Text und ist vorhanden', () => {
    const voices = JSON.parse(readFileSync('public/audio/plus/stimme/index.json', 'utf8')) as Record<string, { s: number; l: number }>;
    for (const [id, v] of Object.entries(voices)) {
      // Levels of a stage that is not part of the game yet may have been recorded already.
      if (!(Number(/^level-(\d+)/.exec(id)?.[1]) > LEVELS.length)) expect(spokenOf(id), id).not.toBe('');
      expect(existsSync(`public/audio/plus/stimme/${id}.webm`), id).toBe(true);
      expect(v.s).toBeGreaterThan(1);
    }
  });

  it.runIf(existsSync('public/audio/plus/stimme/index.json'))('Adele spricht alles, was die Oberfläche von selbst vorliest', () => {
    const voices = JSON.parse(readFileSync('public/audio/plus/stimme/index.json', 'utf8')) as Record<string, unknown>;
    // Texts of the second notebook are needed as soon as their stage is part of the game.
    const later = (id: string) => /^(etappe|post)-/.test(id) ? Number(id.slice(-2)) > GELIEFERT : /^(band-2|noch-)/.test(id) && !GELIEFERT;
    const wanted = [...[...Object.keys(STIMMEN), ...Object.keys(ANSAGEN)].filter((id) => !later(id)), ...allParts().filter((p) => !undelivered(p)).map((p) => `teil-${p.id}`),
      ...LEVELS.flatMap((l) => [...l.fixed, ...l.inventory].map((p) => `teil-${cardOf(p.part, p.params).id}`)),
      ...LEVELS.flatMap((l) => [levelId(l.n), `${levelId(l.n)}-ziel`, ...l.hints.map((_, i) => `${levelId(l.n)}-tipp-${i + 1}`)])];
    expect(wanted.filter((id) => !(id in voices))).toEqual([]);
  });

  it('jede Etappe hat ihr Reisestück, ohne die Datei das Stück des Raums', () => {
    const bank = (...known: string[]) => ({ piece: (n: string) => (known.includes(n) ? {} : undefined) }) as unknown as Bank;
    const level = (n: number, goal: unknown[] = [{}]) => ({ n, world: 'werkstatt', goal }) as LevelDef;
    expect(pieceFor(level(0), bank())).toBe('titel');
    expect(pieceFor(level(0, []), bank())).toBe('werkstatt');
    expect(pieceFor(level(20), bank('reise-01'))).toBe('werkstatt');
    expect([21, 30, 31, 71, 120].map((n) => pieceFor(level(n), bank('reise-01', 'reise-10')))).toEqual(['reise-01', 'reise-01', 'werkstatt', 'werkstatt/abend', 'reise-10']);
  });

  it('die Feder schreibt jeden Text Wort für Wort in erträglicher Zeit', () => {
    for (const [id, text] of Object.entries(STIMMEN)) {
      const { words, seconds } = penPlan(text);
      expect(words.length, id).toBe(text.split(/\s+/).length);
      expect(seconds, id).toBeGreaterThan(2);
      expect(seconds, id).toBeLessThanOrEqual(13);
      words.forEach((w, i) => expect(w.at + w.length, id).toBeLessThanOrEqual((words[i + 1]?.at ?? seconds) + 1e-9));
    }
  });

  it('die Tabellen nennen nur Bauteile, die es gibt', () => {
    const ids = new Set(allParts().map((p) => p.id));
    const named = [...Object.keys(STATES), ...Object.keys(EDGES), ...Object.keys(EVENTS).flatMap((k) => k.split('/')[1] ?? [])];
    for (const n of named) expect(ids, n).toContain(n);
  });

  it('ein Teil einer späteren Etappe braucht nur deren Klangpaket, und erst auf dem Tisch', () => {
    const packs = (names: string[]) => [...new Set(names.map((n) => klang.sounds[n]!.f))].filter((f) => f !== 'effekte.pak');
    const mine = (nr: number) => `etappe-${String(nr).padStart(2, '0')}.pak`;
    expect(packs(effects.filter(always))).toEqual([]);
    const needed = new Set<string>();
    for (const def of allParts()) {
      const w = new SimWorld([{ id: 'x', part: def.id, x: 0, y: 0, z: 0, yaw: 0 }]);
      const names = neededBy(w, effects);
      w.free();
      expect(packs(names), def.id).toEqual(def.etappe && Object.values(klang.sounds).some((s) => s.f === mine(def.etappe!)) ? [mine(def.etappe)] : []);
      for (const n of names) needed.add(n);
    }
    // No sound is packed that nothing ever asks for.
    expect(effects.filter((n) => !always(n) && !needed.has(n) && !/^(hall|feder)_|^[a-z]+_[a-z]+_[ls]$/.test(n))).toEqual([]);
  });

  it('jedes Ereignis der Testmaschinen klingt, mit vorhandenen Klängen und vernünftigem Pegel', () => {
    const seen = new Set<string>();
    const heard = new Set<string>();
    for (const m of Object.values(machines)) {
      if (!Array.isArray(m.what)) continue;
      const w = new SimWorld(m.what as Placement[]);
      let played: string[] = [];
      // Only what the game has in memory for this table may sound.
      const there = new Set([...effects.filter(always), ...neededBy(w, effects)]);
      const fx = new Effects({
        play: (name, o) => {
          expect(there, name).toContain(name);
          expect(o.level, name).toBeLessThanOrEqual(-9);
          expect(Number.isFinite(o.level) && Number.isFinite(o.pos!.x) && (o.rate ?? 1) > 0.3 && (o.rate ?? 1) < 2.1, name).toBe(true);
          played.push(name);
        },
        duck: () => undefined,
      });
      fx.reset(w);
      for (let i = 0; i < 240 * 18; i++) {
        w.step();
        for (const e of w.drainEvents()) {
          const key = `${e.type}/${e.partType}`;
          seen.add(key);
          played = [];
          fx.event(e, w, w.time);
          if (played.length) heard.add(key);
        }
        if (i % 4) continue;
        for (const d of fx.frame(w, 4 / 240, w.time)) {
          heard.add(`~${d.key.split('/')[0]}`);
          // Plain comparison: there are hundreds of thousands of these, expect() for each would take longer than the physics.
          const fine = there.has(d.sound) && klang.sounds[d.sound]?.loop! > 0 && Number.isFinite(d.level) && d.level <= -15 && (d.rate ?? 1) > 0.15 && (d.rate ?? 1) < 2.1;
          if (!fine) expect.fail(`${d.sound} ${d.level} ${d.rate}`);
        }
      }
      w.free();
    }
    const mute = [...seen].filter((k) => !heard.has(k) && !k.startsWith('impact/') && !SILENT.has(k));
    expect(mute).toEqual([]);
    // Everything the parts can emit happens in one of the machines (pipeline/audio/mix/maschinen.json).
    const files = readdirSync('src/sim/parts').map((f) => readFileSync(`src/sim/parts/${f}`, 'utf8')).join('\n');
    const types = new Set([...files.matchAll(/emit\('(\w+)'/g)].map((m) => m[1]!));
    const happened = new Set([...seen].map((k) => k.split('/')[0]!));
    expect([...types].filter((t) => !happened.has(t))).toEqual([]);
    console.log('Ereignisse:', [...seen].sort().join(' '));
  }, 300_000);
});
