import type { MaterialId, SimWorld } from '../sim/index.ts';
import type { Session } from '../game/session.ts';
import type { Bank } from './bank.ts';

/**
 * Which effects are decoded. A second of sound takes 128 KB on the tablet and 192 KB on a computer, and with every part
 * the game has it would be 40 MB and more. So the sounds of a part are only in memory while one of its kind is on the
 * table, blows only for the materials that are there, and everything that is not listed here always. The packs of later
 * stages are only fetched then as well (the app may not have them yet, docs/IPAD.md).
 */
const LUNTE = ['lunte', 'lunte_an'];
const PARTS: Record<string, string[]> = {
  murmel: ['roll_glas_*'], stahlkugel: ['roll_stahl_*'], gummiball: ['roll_gummi_*'], bowlingkugel: ['roll_schwer_*'],
  bande: ['bande'], korb: ['korb_fang'], weiche: ['weiche'], klappbruecke: ['bruecke_*'],
  dominoriese: ['riese_fall'], wippe: ['wippe_wurf'], trampolin: ['federn'], katapult: ['katapult_wurf'], boxhandschuh: ['faustschlag'],
  flaschenzug: ['rolle'], pendelhammer: ['rolle', 'seil_schnitt'], haengegewicht: ['seil_schnitt'], schere: ['schere', 'seil_schnitt'],
  aufziehauto: ['auto_*'], glocke: ['glocke'], blasebalg: ['balg_*'], kuckucksuhr: ['kuckuck_*'],
  druckplatte: ['platte'], ventilator: ['ventilator'], magnet: ['magnet_*'], foerderband: ['band_lauf'], toaster: ['toaster_*'],
  wecker: ['wecker_*'], lampe: ['lampe_*'], laser: ['laser_*'], roboter: ['roboter_*'], grammophon: ['grammophon_*'],
  drehspiegel: ['spiegel_dreh'], hoerrohr: ['trichter_summ'], paternoster: ['paternoster_lauf'], relais: ['schaltkasten'],
  kerze: ['flamme', 'anzuenden', 'ausblasen', ...LUNTE], streichholz: ['streichholz', 'flamme', 'ausblasen'], zuendschnur: LUNTE, zuendschnurkurve: LUNTE,
  kanone: ['kanone', 'roll_schwer_*', ...LUNTE], rakete: ['rakete_start', ...LUNTE], knallfrosch: ['knallfrosch', ...LUNTE],
  ballon: ['ballon_platz', 'seil_schnitt', 'lunte_an'], eisblock: ['eis_schmelz', 'eis_knack', 'eis_weg'],
  giesskanne: ['kanne_kipp', 'wasser_*'], blume: ['blume_*'],
};
const MATERIALS = 'eis|glas|gummi|holz|metall|papier|plastik|stahl|stein|stoff';
const BLOW = new RegExp(`^(${MATERIALS})_(${MATERIALS})_[ls]$`);
/** The bank fetches these on first use: the reverb of the room, and the pen, which only `pur` has. */
const ON_DEMAND = /^(hall|feder)_/;
/** Packs with effects: the first volume in one, the second in one for each of its stages. */
const FILES = /^(effekte|etappe-\d\d)\.pak$/;

const pattern = (list: string[]) => new RegExp(`^(${list.join('|').replaceAll('*', '.*')})$`);
const EACH = new Map(Object.entries(PARTS).map(([id, list]) => [id, pattern(list)]));
const ANY = pattern([...Object.values(PARTS).flat(), 'brutzeln']);

/** Is this effect in memory from the start? Also the soft blow of a part that is put on the table. */
export const always = (name: string): boolean => (BLOW.test(name) ? /(^holz_.*|_holz)_l$/.test(name) : !ANY.test(name) && !ON_DEMAND.test(name));

/** The other effects that this table can need, out of `names`. */
export function neededBy(w: SimWorld, names: string[]): string[] {
  const parts = [...new Set([...w.parts.values()].map((p) => p.def.id))].flatMap((id) => EACH.get(id) ?? []);
  const materials = new Set<MaterialId>();
  w.rapier.colliders.forEach((c) => {
    const info = w.colliderInfo(c);
    if (info && !info.opts.sensor) materials.add(info.opts.material);
  });
  return names.filter((n) => {
    if (always(n)) return false;
    const [, a, b] = BLOW.exec(n) ?? [];
    if (a) return materials.has(a as MaterialId) && materials.has(b as MaterialId);
    return n === 'brutzeln' ? w.ignitables.length > 0 : parts.some((p) => p.test(n));
  });
}

/** Keeps the bank filled with what the current level can need. Runs from the first level on, long before there is an audio context. */
export class Stock {
  /** Everything needed so far is decoded. */
  ready: Promise<unknown>;
  private files: string[];
  private off: (() => void)[];

  constructor(private bank: Bank, private session: Session, private failed: (e: unknown) => void) {
    this.files = bank.files().filter((f) => FILES.test(f));
    this.ready = Promise.all(this.files.map((f) => this.load(f, bank.names(f).filter(always))));
    this.off = [session.on('level', () => this.fill(true)), session.on('change', () => this.fill(false))];
    if (session.level) this.fill(true);
  }

  private fill(tidy: boolean): void {
    const { bank } = this;
    for (const f of this.files) {
      const need = neededBy(this.session.world, bank.names(f));
      // While building, a part that was taken away may come back.
      if (tidy) bank.forget(bank.kept(f).filter((n) => !always(n) && !need.includes(n)));
      const kept = new Set(bank.kept(f));
      this.ready = Promise.all([this.ready, this.load(f, need.filter((n) => !kept.has(n)))]);
    }
  }
  private load(file: string, names: string[]): Promise<unknown> {
    return names.length ? this.bank.load(file, names).catch(this.failed) : Promise.resolve();
  }

  dispose(): void {
    for (const f of this.off) f();
  }
}
