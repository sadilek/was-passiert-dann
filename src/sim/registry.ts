import type { Params, PartDef, PartInstance } from './types.ts';

const defs = new Map<string, PartDef>();

export function registerPart(def: PartDef): PartDef {
  if (defs.has(def.id)) throw new Error(`Bauteil doppelt registriert: ${def.id}`);
  defs.set(def.id, def);
  return def;
}
export function getPart(id: string): PartDef {
  const d = defs.get(id);
  if (!d) throw new Error(`Unbekanntes Bauteil: ${id}`);
  return d;
}
/** The channels a part listens to. */
export const inputsOf = (p: Pick<PartInstance, 'def' | 'params'>): string[] => {
  const ch = p.params['channel'];
  return p.def.inputs?.(p.params) ?? (typeof ch === 'string' ? [ch] : []);
};
export interface Card { id: string; text: string }
/** All sentences there are about a part, the general one first. The id is that of the recording, without `teil-`. */
export const cardsOf = ({ id, blurb, cards = [] }: PartDef): Card[] => [{ id, text: blurb }, ...cards.map((c) => ({ id: `${id}-${c.id}`, text: c.text }))];
/** What the card of a part says. `params`: only what the level has fixed, the player may still change the rest. */
export function cardOf(part: string, params: Params = {}): Card {
  const def = getPart(part);
  const i = def.cards?.findIndex((c) => Object.entries(c.when).every(([k, v]) => params[k] === v)) ?? -1;
  return cardsOf(def)[i + 1]!;
}
export const hasPart = (id: string): boolean => defs.has(id);
export const allParts = (): PartDef[] => [...defs.values()];
