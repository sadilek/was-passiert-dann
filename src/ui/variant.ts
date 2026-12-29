import { getPart } from '../sim/index.ts';
import type { InventoryItem } from '../sim/index.ts';

/** Settings whose value says nothing without the question before it („Brennt schon: Ja“). */
const WORDS: Record<string, string> = {
  'kerze.an.true': 'brennt', 'kerze.an.false': 'aus',
  'blume.licht.true': 'braucht Licht', 'blume.licht.false': 'braucht kein Licht',
  'magnet.ruhe.an': 'lässt bei Strom los', 'magnet.ruhe.aus': 'hält nur bei Strom',
  'weiche.start.links': 'erste Kugel nach links', 'weiche.start.rechts': 'erste Kugel nach rechts',
  'ballon.faden.0.2': 'kurzer Faden', 'ballon.faden.0.4': 'langer Faden', 'ballon.faden.ohne': 'ohne Faden',
};
/** What is laid down about an entry of the inventory, as it stands in brackets behind the name: „rot, 3 Sekunden“. */
export const variantOf = ({ part, params }: Pick<InventoryItem, 'part' | 'params'>): string =>
  (getPart(part).paramSpecs ?? []).filter((s) => params && s.key in params).map((s) => {
    const value = params![s.key], label = s.values.find((v) => v.value === value)?.label ?? '';
    // The labels are written for buttons, with a capital. In a sentence only the nouns keep it.
    const word = WORDS[`${part}.${s.key}.${value}`] ?? (/^(Sonne|Mond)/.test(label) ? label : label.charAt(0).toLowerCase() + label.slice(1));
    return s.key === 'ausgang' ? `schaltet ${word}` : word;
  }).filter(Boolean).join(', ');
