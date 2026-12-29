import { allParts, getPart } from '../sim/index.ts';
import type { LevelDef, Params } from '../sim/index.ts';

/** File name of a pre-rendered icon: `<id>` plus every parameter that differs from the default. */
export function iconName(part: string, params: Params): string {
  const defaults = getPart(part).defaultParams ?? {};
  const extra = Object.keys(params).sort().filter((k) => params[k] !== undefined && params[k] !== defaults[k]).map((k) => `${k}-${params[k]}`);
  return [part, ...extra].join('_').replace(/[^\w.-]/g, '');
}

/**
 * Every icon the interface can ask for: on the shelf, in the goals, and of a part that is carried back to the shelf after
 * the player has set it to something else. What has no file is photographed in the middle of the game, and that costs a
 * tablet more memory and time than anything else.
 */
export function neededIcons(levels: Pick<LevelDef, 'inventory' | 'goal' | 'fixed'>[]): Map<string, { part: string; params: Params }> {
  const all = new Map<string, { part: string; params: Params }>();
  const add = (part: string, params: Params): void => {
    const full = { ...getPart(part).defaultParams, ...params };
    all.set(iconName(part, full), { part, params: full });
  };
  for (const p of allParts()) {
    let variants: Params[] = [{}];
    for (const s of p.paramSpecs ?? []) variants = variants.flatMap((v) => s.values.map((x) => ({ ...v, [s.key]: x.value })));
    for (const v of [{}, ...variants]) add(p.id, v);
  }
  for (const l of levels) {
    for (const i of l.inventory) add(i.part, { ...i.preset, ...i.params });
    for (const g of l.goal) for (const p of l.fixed) if ('part' in g && g.part === p.id) add(p.part, p.params ?? {});
  }
  return all;
}
