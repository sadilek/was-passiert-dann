import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { ENOUGH, letterAfter, levelsOf, Progress, stageOf, STAGES } from '../src/game/progress.ts';
import { Save } from '../src/game/save.ts';
import { Session } from '../src/game/session.ts';
import { BAND1 } from '../src/levels/index.ts';
import { initPhysics } from '../src/sim/index.ts';
import type { LevelDef } from '../src/sim/index.ts';
import { Save as OldSave } from './alt/save-8078dc1.ts';

beforeAll(() => initPhysics());

const KEY = 'was-passiert-dann';
/** What the version of commit 8078dc1 really left behind after all twenty levels (played in the browser, not made up). */
const OLD = readFileSync(new URL('./alt/spielstand-8078dc1.json', import.meta.url), 'utf8').trim();

class Memory {
  map = new Map<string, string>();
  /** Characters that fit in, like the quota of a browser. */
  room = Infinity;
  getItem = (k: string) => this.map.get(k) ?? null;
  setItem = (k: string, v: string) => {
    const others = [...this.map].reduce((s, [q, w]) => s + (q === k ? 0 : w.length), 0);
    if (others + v.length > this.room) throw new Error('QuotaExceededError');
    this.map.set(k, v);
  };
}
const store = (main?: string) => {
  const m = new Memory();
  if (main) m.setItem(KEY, main);
  return m;
};
const open = (m: Memory) => new Save(m as unknown as Storage);
const openOld = (m: Memory) => new OldSave(m as unknown as Storage);

/** The game with so many delivered stages, filled with stand-ins. */
const game = (stages: number): LevelDef[] => [...BAND1,
  ...Array.from({ length: stages }, (_, s) => levelsOf(s + 1).map((n) => ({ ...BAND1[(n - 1) % 20]!, n }))).flat()];
const solve = (p: Progress, l: LevelDef[], n: number, parts = 1) => p.finish(l.find((x) => x.n === n)!, 5, parts);

describe('Der Spielstand des Kindes', () => {
  const now = JSON.parse(OLD) as Save['data'];

  it('ist ein echter: alle zwanzig gelöst, mit Tisch, Lösung, eigener Maschine', () => {
    expect(Object.values(now.levels).filter((r) => r.solved)).toHaveLength(20);
    expect(Object.values(now.levels).every((r) => r.solution!.length > 0)).toBe(true);
    expect(now.machines.length).toBeGreaterThan(0);
    expect(now.seen.length).toBeGreaterThan(0);
  });

  it('kommt unverändert an, und jede Lösung steht wieder auf dem Tisch', () => {
    const m = store(OLD);
    const s = open(m);
    expect(JSON.parse(JSON.stringify(s.data))).toEqual(now);
    const session = new Session();
    for (const l of BAND1) {
      session.load(l, s.data.levels[l.n]!.solution);
      expect(session.placements, `Level ${l.n}`).toHaveLength(now.levels[l.n]!.solution!.length);
    }
    s.flush();
    expect(JSON.parse(m.getItem(KEY)!)).toEqual(now);
  });

  it('liegt vor dem ersten Schreiben als Kopie daneben, und die bleibt', () => {
    const m = store(OLD);
    const s = open(m);
    s.level(21).solved = true;
    s.flush();
    expect(m.getItem(`${KEY}.sicherung`)).toBe(OLD);
    s.data.levels = {};
    s.flush();
    open(m).flush();
    expect(m.getItem(`${KEY}.sicherung`)).toBe(OLD);
    // Nobody who starts today needs one.
    const fresh = store();
    open(fresh).flush();
    expect(fresh.map.has(`${KEY}.sicherung`)).toBe(false);
  });

  it('übersteht, dass eine ältere Version darüberläuft', () => {
    const m = store(OLD);
    const l = game(2);
    const s = open(m);
    const p = new Progress(s, l);
    for (const n of [21, 22, 23, 24, 25, 26, 27, 31]) solve(p, l, n);
    s.level(32).table = [{ part: 'domino', x: 0.1, y: 0, z: 0, yaw: 45 }];
    s.data.current = 32;
    for (let i = 0; i < 300; i++) s.once(`stimme:nr-${i}`);
    s.once('gelesen:post-01');
    s.flush();
    const before = JSON.parse(JSON.stringify(s.data));

    const old = openOld(m);
    expect(old.damaged).toBe(false);
    expect(old.data.current).toBe(20);
    expect(Object.keys(old.data.levels)).toHaveLength(20);
    // It is played, too: another level, another machine.
    old.data.current = 5;
    old.level(5).bestTime = 1.5;
    old.data.machines.push({ id: 'neu', name: 'Aus der alten Version', world: 'labor', parts: [], saved: 1.8e12 });
    old.flush();

    const again = open(m);
    expect(again.data.levels).toEqual({ ...before.levels, 5: { ...before.levels[5], bestTime: 1.5 } });
    expect(again.data.current).toBe(32);
    expect(new Set(again.data.seen)).toEqual(new Set(before.seen));
    expect(again.data.machines.map((x) => x.name)).toContain('Aus der alten Version');
    expect(again.data.settings).toEqual(before.settings);
  });

  it('übersteht eine Version, die weniger Etappen kennt', () => {
    const m = store(OLD);
    const s = open(m);
    const l = game(4);
    const p = new Progress(s, l);
    for (const stage of [1, 2, 3]) for (const n of levelsOf(stage)) solve(p, l, n);
    s.data.current = 51;
    s.flush();
    for (const stages of [0, 1]) {
      const t = open(m);
      const q = new Progress(t, game(stages));
      expect(q.exists(q.resume)).toBe(true);
      expect(q.stars()).toBeLessThanOrEqual(q.most);
      t.once(`irgendwas-${stages}`);
      t.flush();
    }
    const again = open(m);
    expect(again.data.current).toBe(51);
    expect(new Progress(again, l).count(3)).toBe(10);
  });

  it('verliert nichts, wenn eine der beiden Hälften unlesbar ist', () => {
    const m = store(OLD);
    const s = open(m);
    s.level(21).solved = true;
    s.flush();
    const [main, more] = [m.getItem(KEY)!, m.getItem(`${KEY}.band2`)!];
    m.setItem(`${KEY}.band2`, '{"levels"');
    const a = open(m);
    a.flush();
    expect(a.damaged).toBe(true);
    expect(JSON.parse(m.getItem(KEY)!).levels).toEqual(now.levels);
    expect(m.getItem(`${KEY}.band2.defekt`)).toBe('{"levels"');
    m.setItem(`${KEY}.band2`, more);
    m.setItem(KEY, main.slice(0, 500));
    // The copy from before the second notebook steps in for the first one.
    const b = open(m);
    b.flush();
    expect(JSON.parse(m.getItem(KEY)!).levels).toEqual(now.levels);
    expect(b.data.levels[21]!.solved).toBe(true);
    expect(m.getItem(`${KEY}.defekt`)).toBe(main.slice(0, 500));
  });

  it('wirft bei vollem Speicher eher die Kopie weg als den Fortschritt', () => {
    const m = store(OLD);
    m.room = OLD.length * 2 + 2500;
    const s = open(m);
    s.flush();
    expect(m.getItem(`${KEY}.sicherung`)).toBe(OLD);
    const l = game(1);
    const p = new Progress(s, l);
    for (const n of levelsOf(1)) {
      solve(p, l, n);
      s.level(n).solution = BAND1[9]!.solution.map((x) => ({ ...x }));
      s.flush();
    }
    expect(new Progress(open(m), l).count(1)).toBe(10);
  });

  it('löscht auf Wunsch beide Bände', () => {
    const m = store(OLD);
    const s = open(m);
    s.level(21).solved = true;
    s.data.settings.captions = true;
    s.erase();
    const t = open(m);
    expect(t.data.levels).toEqual({});
    expect(t.data.current).toBe(1);
    expect(t.data.settings.captions).toBe(true);
  });
});

describe('Freischalten', () => {
  it('ohne gelieferte Etappe ist alles wie bisher', () => {
    const s = open(store(OLD));
    const p = new Progress(s, game(0));
    expect([p.band2, p.most, p.resume, p.next(20), p.unlocked(21), p.stars()]).toEqual([false, 60, 20, null, false, Object.values(s.data.levels).reduce((n, r) => n + 1 + Number(r.noHint) + Number(r.par), 0)]);
  });

  it('der erste Band öffnet weiter ein Level nach dem anderen, vom zweiten ist nichts zu sehen', () => {
    const s = open(store());
    const l = game(3);
    const p = new Progress(s, l);
    for (let n = 1; n <= 20; n++) {
      expect(p.band2).toBe(false);
      expect(p.most).toBe(60);
      expect(p.resume).toBe(n);
      expect(l.filter((x) => p.unlocked(x.n)).map((x) => x.n)).toEqual(Array.from({ length: n }, (_, i) => i + 1));
      solve(p, l, n);
    }
    expect(p.band2).toBe(true);
    expect(p.most).toBe(150);
    expect(p.resume).toBe(21);
  });

  it('in einer Etappe sind die nächsten drei ungelösten offen, nach sieben die nächste Etappe', () => {
    const s = open(store(OLD));
    const l = game(2);
    const p = new Progress(s, l);
    const free = () => l.filter((x) => stageOf(x.n) && p.unlocked(x.n)).map((x) => x.n);
    expect(free()).toEqual([21, 22, 23]);
    solve(p, l, 22);
    expect(free()).toEqual([21, 22, 23, 24]);
    expect(p.next(22)).toBe(23);
    for (const n of [23, 24, 25, 26]) solve(p, l, n);
    expect(p.next(26)).toBe(27);
    solve(p, l, 27);
    expect([p.count(1), p.stageOpen(2), p.letter(1)]).toEqual([6, false, false]);
    solve(p, l, 28);
    expect([p.count(1), p.stageOpen(2), p.letter(1)]).toEqual([ENOUGH, true, true]);
    expect(p.open(1)).toEqual([21, 29, 30]);
    expect(p.open(2)).toEqual([31, 32, 33]);
    for (const n of [29, 30]) solve(p, l, n);
    // What was left out comes first, then the journey goes on.
    expect(p.next(30)).toBe(21);
    solve(p, l, 21);
    expect(p.next(21)).toBe(31);
  });

  it('wer am Ende der gelieferten Etappen wartet, findet die neue', () => {
    const m = store(OLD);
    const s = open(m);
    const l = game(1);
    const p = new Progress(s, l);
    s.data.current = 21;
    for (const n of levelsOf(1)) solve(p, l, n);
    expect([p.next(30), s.data.current, p.resume, p.delivered(2)]).toEqual([null, 30, 30, false]);
    s.flush();
    const q = new Progress(open(m), game(2));
    expect([q.stageOpen(2), q.resume, q.next(30)]).toEqual([true, 31, 31]);
  });

  it('ein altes Level noch einmal zu spielen, verstellt „Weiterspielen“ nicht', () => {
    const s = open(store(OLD));
    const l = game(2);
    const p = new Progress(s, l);
    for (const n of [21, 22, 24, 25, 26, 27, 28, 31]) solve(p, l, n);
    s.data.current = 32;
    expect(p.resume).toBe(32);
    // Kitchen, level 9: opened, something moved, given up; then again, this time to the end.
    s.data.current = 9;
    s.level(9).table = [{ part: 'holzklotz', x: 0, y: 0, z: 0, yaw: 0 }] as never;
    expect(p.resume).toBe(32);
    solve(p, l, 9);
    expect([s.data.current, p.resume, p.next(9)]).toEqual([32, 32, 10]);
    // The same within the journey: 23 was left out, but the place is the North Sea.
    s.data.current = 22;
    solve(p, l, 22);
    expect([p.resume, p.next(22)]).toEqual([32, 23]);
    // Whoever is at 23 right now stays there.
    s.data.current = 23;
    expect(p.resume).toBe(23);
  });

  it('niemand sitzt fest: mit jeder Zahl von Etappen lässt sich alles lösen, in jeder Reihenfolge', () => {
    let seed = 11;
    const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let stages = 0; stages <= STAGES; stages++) {
      const l = game(stages);
      const s = open(store(OLD));
      const p = new Progress(s, l);
      for (let i = 0; i < stages * 10; i++) {
        const left = l.filter((x) => !p.solved(x.n) && p.unlocked(x.n)).map((x) => x.n);
        expect(left.length).toBeGreaterThan(0);
        for (let k = 1; k <= stages; k++) expect(left.filter((n) => stageOf(n) === k).length).toBeLessThanOrEqual(3);
        solve(p, l, left[rnd(left.length)]!);
      }
      expect(l.every((x) => p.solved(x.n))).toBe(true);
      expect(p.stars()).toBeLessThanOrEqual(p.most);
      expect(Array.from({ length: STAGES }, (_, k) => p.letter(k + 1))).toEqual(Array.from({ length: STAGES }, (_, k) => k < stages));
    }
    expect([letterAfter(1), letterAfter(10)]).toEqual([7, 10]);
  });

  it('der letzte Brief kommt erst, wenn alle hundertzwanzig laufen, und der Knopf führt zu den übersprungenen', () => {
    const l = game(STAGES);
    const p = new Progress(open(store(OLD)), l);
    for (let k = 1; k < STAGES; k++) for (const n of levelsOf(k).slice(0, ENOUGH)) solve(p, l, n);
    for (const n of levelsOf(STAGES)) solve(p, l, n);
    expect([p.count(STAGES), p.missing, p.letter(STAGES)]).toEqual([10, 27, false]);
    expect(p.next(120)).toBe(28);
    let n = p.next(120), steps = 0;
    while (n !== null) {
      expect(p.letter(STAGES)).toBe(false);
      solve(p, l, n);
      n = p.next(n);
      steps++;
    }
    expect([steps, p.missing, p.letter(STAGES)]).toEqual([27, 0, true]);
  });

  it('der Knopf „Nächstes Level“ führt durch das ganze Tagebuch', () => {
    const l = game(STAGES);
    const s = open(store(OLD));
    const p = new Progress(s, l);
    let n: number | null = 21, steps = 0;
    while (n !== null) {
      solve(p, l, n);
      n = p.next(n);
      steps++;
    }
    expect(steps).toBe(100);
  });
});

describe('Auf Anhieb', () => {
  const l = BAND1[0]!;
  /** A run as the game books it. */
  const run = (s: Save) => { s.level(l.n).runs = (s.level(l.n).runs ?? 0) + 1; };

  it('gilt nur für den allerersten Lauf ohne Tipp', () => {
    const s = open(store()), p = new Progress(s, [...BAND1]);
    p.begin(l.n);
    run(s);
    expect(p.finish(l, 5, 1).atOnce).toBe(true);
    // Solved, and the table cleared: the count begins again, but it is no longer new.
    expect(p.begin(l.n)).toMatchObject({ runs: 0, hints: 0 });
    run(s);
    expect(p.finish(l, 5, 1).atOnce).toBe(false);
  });
  it('zählt Fehlversuche auch nach dem Verlassen und Neuladen weiter', () => {
    const m = store(), s = open(m);
    new Progress(s, [...BAND1]).begin(l.n);
    s.level(l.n).table = [{ part: 'domino', x: 0, y: 0, z: 0, yaw: 0 }];
    run(s);
    s.flush();
    const t = open(m), p = new Progress(t, [...BAND1]);
    expect(p.begin(l.n).runs).toBe(1);
    run(t);
    expect(p.finish(l, 5, 1).atOnce).toBe(false);
  });
  it('gilt nicht mit Tipp', () => {
    const s = open(store()), p = new Progress(s, [...BAND1]);
    p.begin(l.n).hints = 1;
    run(s);
    expect(p.finish(l, 5, 1)).toMatchObject({ atOnce: false, noHint: false });
  });
  it('behauptet bei einem Tisch aus einer älteren Fassung nichts', () => {
    const s = open(store()), p = new Progress(s, [...BAND1]);
    s.level(l.n).table = [{ part: 'domino', x: 0, y: 0, z: 0, yaw: 0 }];
    // Neither a number of runs, nor that it was the first one.
    expect(p.begin(l.n).runs).toBeUndefined();
    expect(p.finish(l, 5, 1).atOnce).toBe(false);
    s.level(l.n).table = [];
    expect(p.begin(l.n).runs).toBe(0);
  });
});
