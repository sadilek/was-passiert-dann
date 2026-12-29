import type { LevelDef } from '../sim/index.ts';
import type { LevelRecord, Save } from './save.ts';

/** The first notebook: five rooms with four levels each, opened one after the other. */
export const LEVEL_COUNT = 20;
export const LEVELS_PER_WORLD = 4;
/** The second one: ten stages with ten levels each, 21 … 120 (docs/BAND2.md). */
export const STAGES = 10;
export const LEVELS_PER_STAGE = 10;
/** So many unsolved levels of a stage are open at a time, so that nobody gets stuck. */
const CHOICE = 3;
/** So many solved ones open the next stage. */
export const ENOUGH = 7;

/** 1 … 10, or 0 for a level of the first notebook. */
export const stageOf = (n: number): number => (n > LEVEL_COUNT ? Math.ceil((n - LEVEL_COUNT) / LEVELS_PER_STAGE) : 0);
/** Numbers of the levels in a stage. */
export const levelsOf = (stage: number): number[] => Array.from({ length: LEVELS_PER_STAGE }, (_, i) => LEVEL_COUNT + (stage - 1) * LEVELS_PER_STAGE + i + 1);
/** The letter at the end of a stage comes when the next one opens. The very last one ends the story: see `Progress.letter`. */
export const letterAfter = (stage: number): number => (stage === STAGES ? LEVELS_PER_STAGE : ENOUGH);
export const starsOf = (r: LevelRecord | undefined): number => (r?.solved ? 1 + Number(r.noHint) + Number(r.par) : 0);

/** Which levels are open, what a finished run is worth. */
export class Progress {
  constructor(private save: Save, private levels: LevelDef[], private all = false) {}

  exists(n: number): boolean {
    return this.levels.some((l) => l.n === n);
  }
  solved(n: number): boolean {
    return Boolean(this.save.data.levels[n]?.solved);
  }

  /** A stage is part of the game once it has levels. */
  delivered(stage: number): boolean {
    return levelsOf(stage).some((n) => this.exists(n));
  }
  /** Solved levels of a stage. */
  count(stage: number): number {
    return levelsOf(stage).filter((n) => this.solved(n)).length;
  }
  /** Whoever has once been in a stage stays in, whatever happens to the rest. */
  stageOpen(stage: number): boolean {
    if (this.all || (stage === 1 ? this.solved(LEVEL_COUNT) : this.count(stage - 1) >= ENOUGH)) return true;
    return Object.entries(this.save.data.levels).some(([n, r]) => stageOf(Number(n)) >= stage && r.solved);
  }
  /** The second notebook has arrived, and there is something in it. */
  get band2(): boolean {
    return this.delivered(1) && this.stageOpen(1);
  }
  /** The letter at the end of this stage has come. In the last one Adele counts all machines, those that were left out on the way too. */
  letter(stage: number): boolean {
    return this.count(stage) >= letterAfter(stage) && (stage < STAGES || !this.missing);
  }
  /** So many levels are still unsolved. */
  get missing(): number {
    return this.levels.filter((l) => !this.solved(l.n)).length;
  }

  unlocked(n: number): boolean {
    if (this.all || n === 1) return true;
    const stage = stageOf(n);
    if (!stage) return this.solved(n - 1);
    return this.open(stage).includes(n) || (this.solved(n) && this.exists(n));
  }
  /** What there is to solve in a stage right now, three at most. */
  open(stage: number): number[] {
    return this.stageOpen(stage) ? levelsOf(stage).filter((n) => this.exists(n) && !this.solved(n)).slice(0, CHOICE) : [];
  }
  get sandbox(): boolean {
    return this.all || this.solved(Math.min(4, this.levels.length));
  }

  /**
   * Where to go from a level that has just been solved. In a stage: the next unsolved one, then those that were left out,
   * then the stages after it, and at the end of the road whatever was left out in those before. null: nothing left for now.
   */
  next(n: number): number | null {
    const stage = stageOf(n);
    if (!stage) return n < LEVEL_COUNT && this.exists(n + 1) ? n + 1 : null;
    const here = this.open(stage);
    const stages = Array.from({ length: STAGES }, (_, i) => i + 1);
    return here.find((k) => k > n) ?? here[0] ?? [...stages.slice(stage), ...stages.slice(0, stage)].flatMap((s) => this.open(s))[0] ?? null;
  }
  /**
   * The level for "Weiterspielen": the one that was open last, unless it had been solved before. Whoever plays an old
   * level again, or lets somebody else try one, does not lose the place. Its table is kept all the same.
   */
  get resume(): number {
    const { current } = this.save.data;
    if (!this.exists(current)) return this.levels.at(-1)!.n;
    return this.solved(current) ? this.front ?? current : current;
  }
  /** Where the journey goes on after the last level that has been solved. A new stage may have arrived since then. */
  private get front(): number | null {
    const last = this.levels.findLast((l) => this.solved(l.n))?.n ?? 0;
    return last === LEVEL_COUNT ? this.open(1)[0] ?? null : this.next(last);
  }

  /** Of one level, of the first notebook, or of everything there is to collect so far. */
  stars(n?: number | 'band1'): number {
    if (typeof n === 'number') return starsOf(this.save.data.levels[n]);
    return this.levels.reduce((s, l) => s + (n && stageOf(l.n) ? 0 : this.stars(l.n)), 0);
  }
  /** As many stars as there are to collect. Nobody hears of the second notebook before it has arrived. */
  get most(): number {
    return 3 * (this.band2 ? this.levels.length : LEVEL_COUNT);
  }

  /** The record of a level that is being opened. A solved one with an empty table starts from scratch, as if new. */
  begin(n: number): LevelRecord {
    const r = this.save.level(n);
    if (r.solved && !r.table.length) {
      r.hints = 0; // another chance for the star without hints
      r.runs = 0;
    }
    if (!r.table.length && !r.hints) r.runs ??= 0; // of a table from an older game nobody knows how often it has been tried
    this.save.touch();
    return r;
  }
  /**
   * Books a success and returns what this very run achieved plus which stars are new. `atOnce`: the very first run of a
   * level never solved before, and without a hint.
   */
  finish(level: LevelDef, time: number, parts: number): { solved: true; noHint: boolean; par: boolean; atOnce: boolean; fresh: string[] } {
    const r = this.save.level(level.n);
    const atOnce = !r.solved && r.hints === 0 && r.runs !== undefined && r.runs <= 1;
    const run = { solved: true as const, noHint: r.hints === 0, par: parts <= level.parParts };
    const fresh = (['solved', 'noHint', 'par'] as const).filter((k) => run[k] && !r[k]);
    for (const k of fresh) r[k] = true;
    r.bestTime = Math.min(r.bestTime ?? Infinity, time);
    r.bestParts = Math.min(r.bestParts ?? Infinity, parts);
    if (level.n === this.save.data.current) this.save.data.current = (fresh.includes('solved') ? this.next(level.n) : this.front) ?? level.n;
    this.save.touch();
    return { ...run, atOnce, fresh };
  }
}
