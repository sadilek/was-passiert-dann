import type { LevelDef, PartDef } from '../sim/types.ts';
import { level01 } from './level01.ts';
import { level02 } from './level02.ts';
import { level03 } from './level03.ts';
import { level04 } from './level04.ts';
import { level05 } from './level05.ts';
import { level06 } from './level06.ts';
import { level07 } from './level07.ts';
import { level08 } from './level08.ts';
import { level09 } from './level09.ts';
import { level10 } from './level10.ts';
import { level11 } from './level11.ts';
import { level12 } from './level12.ts';
import { level13 } from './level13.ts';
import { level14 } from './level14.ts';
import { level15 } from './level15.ts';
import { level16 } from './level16.ts';
import { level17 } from './level17.ts';
import { level18 } from './level18.ts';
import { level19 } from './level19.ts';
import { level20 } from './level20.ts';

import { etappe01 } from './etappe01/index.ts';
import { etappe02 } from './etappe02/index.ts';
import { etappe03 } from './etappe03/index.ts';
import { etappe04 } from './etappe04/index.ts';
import { etappe05 } from './etappe05/index.ts';
import { etappe06 } from './etappe06/index.ts';
import { etappe07 } from './etappe07/index.ts';
import { etappe08 } from './etappe08/index.ts';
import { etappe09 } from './etappe09/index.ts';
import { etappe10 } from './etappe10/index.ts';

/** The first notebook: four levels in each room. */
export const BAND1: LevelDef[] = [level01, level02, level03, level04, level05, level06, level07, level08, level09, level10, level11, level12, level13, level14, level15, level16, level17, level18, level19, level20];
/** The second one: ten stages of ten levels (docs/BAND2.md). */
export const ETAPPEN: LevelDef[][] = [etappe01, etappe02, etappe03, etappe04, etappe05, etappe06, etappe07, etappe08, etappe09, etappe10];
/** So many stages are finished, tested and part of the game. Only the coordinator changes this. */
export const GELIEFERT = 10;

/** Unfinished stages as well: the dev server with ?entwurf, tools and tests with WPD_ENTWURF=1. Never in a build. */
const entwurf = typeof location === 'undefined'
  ? Boolean((globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env['WPD_ENTWURF'])
  : import.meta.env.DEV && new URLSearchParams(location.search).has('entwurf');

/** A part whose stage is not part of the game yet (PartDef.etappe): nobody finds it in Freies Bauen, and it may lack icon or voice. */
export const undelivered = (p: Pick<PartDef, 'etappe'>): boolean => !entwurf && (p.etappe ?? 0) > GELIEFERT;

export const LEVELS: LevelDef[] = [...BAND1, ...ETAPPEN.slice(0, entwurf ? ETAPPEN.length : GELIEFERT).flat()];
