import { registerPart } from '../registry.ts';
import type { PartInstance } from '../types.ts';
import { AUSGANG, KANAL, spec } from './strom.ts';

/** Seconds the armature needs. Shorter flickers do not get through, and a relay that switches itself off only buzzes. */
const DELAY = 0.05;

/**
 * Relay with two inputs `a` and `b` and an output. `und`: on while both inputs are on. `nicht`: on while `a` is off, `b`
 * is not connected. What holds from the start holds at once and without a click.
 * state: on
 */
registerPart({
  id: 'relais', name: 'Relais', blurb: 'Pförtner für Strom. Hält sich streng an die Vorschrift.', category: 'strom', yawStep: 45, etappe: 9,
  cards: [
    { id: 'und', when: { art: 'und' }, text: 'Gibt erst Strom, wenn beide Eingänge welchen haben. Einer allein genügt ihm nicht.' },
    { id: 'nicht', when: { art: 'nicht' }, text: 'Gibt Strom, solange am Eingang keiner ankommt. Kommt welcher, macht es zu.' },
  ],
  defaultParams: { a: 'rot', b: 'blau', ausgang: 'gelb', art: 'und' },
  paramSpecs: [
    { ...KANAL, key: 'a', label: 'Eingang' }, { ...KANAL, key: 'b', label: 'Zweiter Eingang' }, AUSGANG,
    spec('art', 'Gibt Strom', ['und', 'wenn beide an sind'], ['nicht', 'wenn der Eingang aus ist']),
  ],
  inputs: (p) => (p['art'] === 'und' ? [String(p['a']), String(p['b'])] : [String(p['a'])]),
  // The gate on top opens to 0.1.
  bounds: () => [{ c: [0, 0.05, 0], h: [0.05, 0.05, 0.04] }],
  build(b, p) {
    const s = b.part.state;
    s['on'] = false;
    const { world, part } = b;
    b.collider(b.root, b.R.ColliderDesc.cuboid(0.05, 0.035, 0.04), { material: 'metall', at: [0, 0.035, 0] });
    const rule = (): boolean => (p['art'] === 'und' ? world.isOn(p['a'] as string) && world.isOn(p['b'] as string) : !world.isOn(p['a'] as string));
    /**
     * Until then it only watches: light cells report in the first tick what they saw from the start, and a relay behind
     * other relays has to wait for those. Otherwise its output would flash once and start clocks and mirrors.
     */
    let settled = 2;
    let waiting = 0;
    const set = (on: boolean): void => {
      s['on'] = on;
      b.setSignal(on, p['ausgang'] as string);
    };
    return {
      settle() {
        settled = 2 + rank(part, [...world.parts.values()].filter((x) => x.def.id === 'relais'));
      },
      onSignal() {}, // it looks at both inputs itself
      tick(dt) {
        if (world.tick < settled) return;
        const on = rule();
        if (world.tick === settled) {
          if (on) set(true);
          return;
        }
        waiting = on === s['on'] ? 0 : waiting + dt;
        if (waiting < DELAY - 1e-9) return;
        waiting = 0;
        set(on);
        b.emit('click', { pos: b.toWorld([0, 0.05, 0]), strength: 0.4 });
      },
    };
  },
});

/** How many relays stand one behind the other before this one; in a ring as many as there are. */
function rank(p: PartInstance, all: PartInstance[]): number {
  const ranks = new Map(all.map((q) => [q, 0]));
  for (let i = 0; i < all.length; i++) for (const q of all) for (const before of all) {
    const n = Math.min(all.length, ranks.get(before)! + 1);
    if (n > ranks.get(q)! && q.def.inputs!(q.params).includes(String(before.params['ausgang']))) ranks.set(q, n);
  }
  return ranks.get(p)!;
}
