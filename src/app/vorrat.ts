import type { Geraet } from '../game/geraet.ts';
import type { WorldId } from '../sim/types.ts';
import { antwort, dateienFuer, FERTIG, hashVon, NETZ, speicherName, speicherUrl } from './verzeichnis.ts';
import type { Datei, Verzeichnis } from './verzeichnis.ts';
import { reihenfolge, stufeVon, ZIMMER } from './zimmer.ts';
import type { Stufe } from './zimmer.ts';

export type Anteile = Record<WorldId, number>;
/**
 * 0…1 each: `anteil` of all bytes, `raeume` per room, `haus` all five rooms together, `post` all stages of the second notebook.
 * `rest`: seconds that what is missing in the rooms will take at the present speed, once they are complete the stages;
 * null = not known yet.
 */
export interface Meldung { anteil: number; fertig: boolean; gesamt: number; pausiert: boolean; raeume: Anteile; haus: number; post: number; rest: number | null }

/**
 * Bytes and requests on their way at once. A few large files in memory at the same time are what a tablet cannot stand
 * next to the game. The small ones have to go together: over a WLAN each request waits up to 150 ms for its answer.
 */
const ZUGLEICH = 40e6, ANFRAGEN = 12;
type SDatei = Datei & { stufe: Stufe };
const schlaf = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Within a room or stage: what the game needs to start at all, then the room, its parts, sound, the film, pictures. */
const REIHENFOLGE = [/^(index|assets|basis|textures|manifest)/, /shader\//, /envs\//, /^(tablet\/)?(models|vfx|icons)\//, /^audio\/[^/]*\/[^/]*$/, /^film/, /^audio\//];
const rang = (d: Datei): number => {
  const i = REIHENFOLGE.findIndex((r) => r.test(d.pfad));
  return i < 0 ? REIHENFOLGE.length : i;
};
const alleAuf = (n: number): Anteile => Object.fromEntries(ZIMMER.map((z) => [z, n])) as Anteile;

/** Bytes per second over the last seconds. */
class Tempo {
  private marken: [t: number, bytes: number][] = [];
  /** For the test run: everything that has come over the network and how long that took. */
  bytes = 0;
  sekunden = 0;
  private seit = 0;

  zaehle(n: number): void {
    const t = performance.now();
    this.bytes += n;
    if (t - this.seit > 2000) this.seit = t; // there was a pause
    else this.sekunden += (t - this.seit) / 1000;
    this.seit = t;
    this.marken.push([t, this.bytes]);
    while (this.marken.length > 2 && t - this.marken[0]![0] > 8000) this.marken.shift();
  }
  get jetzt(): number | null {
    const [a, b] = [this.marken[0], this.marken.at(-1)];
    return a && b && b[0] - a[0] > 1500 ? ((b[1] - a[1]) / (b[0] - a[0])) * 1000 : null;
  }
}

/**
 * Loads all files of a version that are not on the device yet. Runs in the page; stopping at any time loses at most the
 * files in flight. While `darf()` says no, nothing is asked for and nothing is read: what is on its way waits as well.
 */
export class Vorrat {
  private lauf = 0;
  private flug = 0;
  readonly tempo = new Tempo();

  /** @param level the level the player will play next; decides what comes first */
  constructor(private scope: string, private geraet: Geraet, private darf: () => boolean = () => true, private level: () => number | Promise<number> = () => 1) {}

  /**
   * Takes the next file as soon as it is allowed; undefined = nothing left. A small file may overtake a large one that has
   * to wait, but only within its room or stage: otherwise the other rooms take the line from the one the player is waiting for.
   */
  private async naechste(offen: SDatei[], weiter: () => boolean): Promise<SDatei | undefined> {
    while (offen.length && weiter()) {
      const darf = this.darf(), i = darf ? offen.findIndex((d) => d.stufe === offen[0]!.stufe && (!this.flug || this.flug + d.bytes <= ZUGLEICH)) : -1;
      if (i >= 0) return offen.splice(i, 1)[0];
      await schlaf(darf ? 40 : 300);
    }
    return undefined;
  }

  private async ordnung(): Promise<{ stufe: (pfad: string) => Stufe; folge: Stufe[] }> {
    const [{ BAND1, LEVELS }, { neueTeile }] = await Promise.all([import('../levels/index.ts'), import('./lieferung.ts')]);
    return { stufe: stufeVon(BAND1, neueTeile()), folge: reihenfolge(await this.level(), LEVELS) };
  }

  /** @returns true if everything is there */
  async lade(v: Verzeichnis, melde: (m: Meldung) => void): Promise<boolean> {
    const ich = ++this.lauf;
    // Without an order if this version is broken: the next one must still come.
    const { stufe, folge } = await this.ordnung().catch(() => ({ stufe: (): Stufe => ZIMMER[0]!, folge: [...ZIMMER] as Stufe[] }));
    const liste = dateienFuer(v, this.geraet).map((d) => ({ ...d, stufe: stufe(d.pfad) }));
    // A new version may bring a stage that this one does not know yet.
    for (const d of liste) if (!folge.includes(d.stufe)) folge.push(d.stufe);
    // Two files with the same contents are loaded once, for whoever needs them first.
    const alle = [...new Map(liste.sort((a, b) => folge.indexOf(b.stufe) - folge.indexOf(a.stufe)).map((d) => [d.hash, d])).values()];
    const gesamt = alle.reduce((n, d) => n + d.bytes, 0), je = new Map<Stufe, number>(), hat = new Map<Stufe, number>();
    const zu = (m: Map<Stufe, number>, s: Stufe, n: number) => m.set(s, (m.get(s) ?? 0) + n);
    for (const d of alle) zu(je, d.stufe, d.bytes);
    const c = await caches.open(speicherName(this.scope));
    const da = new Set((await c.keys()).map((r) => r.url));
    const offen = alle.filter((d) => !da.has(speicherUrl(this.scope, d.hash)))
      .sort((a, b) => folge.indexOf(a.stufe) - folge.indexOf(b.stufe) || rang(a) - rang(b) || a.bytes - b.bytes);
    for (const d of alle) zu(hat, d.stufe, d.bytes);
    for (const d of offen) zu(hat, d.stufe, -d.bytes);
    const summe = (m: Map<Stufe, number>, stufen: Stufe[]) => stufen.reduce((n, s) => n + (m.get(s) ?? 0), 0);
    const anteil = (...stufen: Stufe[]) => {
      const n = summe(je, stufen);
      return n ? Math.min(1, summe(hat, stufen) / n) : 1;
    };
    const post = folge.filter((s) => !(ZIMMER as Stufe[]).includes(s));
    let pausiert = false, zuletzt = 0;
    const sag = (always = false) => {
      const now = performance.now();
      if (!always && now - zuletzt < 200) return;
      zuletzt = now;
      const tempo = this.tempo.jetzt, haus = anteil(...ZIMMER), noch = haus < 0.9999 ? ZIMMER : post;
      melde({
        anteil: anteil(...folge), fertig: false, gesamt, pausiert, rest: tempo ? (summe(je, noch) - summe(hat, noch)) / tempo : null,
        raeume: Object.fromEntries(ZIMMER.map((z) => [z, anteil(z)])) as Anteile, haus, post: anteil(...post),
      });
    };
    sag(true);
    let grund: unknown = null;
    const weiter = () => !grund && ich === this.lauf;
    await Promise.all(Array.from({ length: ANFRAGEN }, async () => {
      for (let d = await this.naechste(offen, weiter); d; d = await this.naechste(offen, weiter)) {
        const { stufe: z } = d;
        let teil = 0;
        this.flug += d.bytes;
        try {
          await this.hole(c, d, (n) => {
            teil += n;
            // Only complete files make a room whole: the last bit follows when this one is stored.
            zu(hat, z, n * 0.999);
            this.tempo.zaehle(n);
            sag();
          });
          zu(hat, z, d.bytes - teil * 0.999);
          sag();
        } catch (e) {
          zu(hat, z, -teil * 0.999);
          grund ??= e;
        } finally {
          this.flug -= d.bytes;
        }
      }
    }));
    if (ich !== this.lauf) return false;
    if (grund) {
      console.info('[app] Laden für unterwegs pausiert:', grund instanceof Error ? grund.message : grund);
      pausiert = true;
      sag(true);
      return false;
    }
    await c.put(speicherUrl(this.scope, FERTIG), new Response(v.version));
    melde({ anteil: 1, fertig: true, gesamt, pausiert: false, raeume: alleAuf(1), haus: 1, post: 1, rest: 0 });
    return true;
  }

  private async hole(c: Cache, d: Datei, weiter: (n: number) => void): Promise<void> {
    const url = new URL(d.pfad.split('/').map(encodeURIComponent).join('/'), this.scope);
    // In the meantime the game may have needed it itself; then the service worker has kept it.
    if (await c.match(speicherUrl(this.scope, d.hash))) return;
    let gezaehlt = 0;
    for (const cache of ['default', 'reload'] as const) {
      const r = await fetch(url, { cache, headers: { [NETZ]: '1' } });
      if (!r.ok || !r.body) throw new Error(`${d.pfad}: ${r.status}`);
      const data = new Uint8Array(d.bytes);
      const leser = r.body.getReader();
      let at = 0, passt = true;
      for (let s = await leser.read(); !s.done; s = await leser.read()) {
        if (at + s.value.length > d.bytes) {
          passt = false;
          await leser.cancel();
          break;
        }
        data.set(s.value, at);
        at += s.value.length;
        if (at > gezaehlt) {
          weiter(at - gezaehlt);
          gezaehlt = at;
        }
        while (!this.darf()) await schlaf(200);
      }
      if (passt && at === d.bytes && (await hashVon(data.buffer)) === d.hash) {
        await c.put(speicherUrl(this.scope, d.hash), antwort(data.buffer, r, d.pfad));
        return;
      }
      // An old copy in the browser's own cache: once more, from the server this time.
    }
    throw new Error(`${d.pfad} passt nicht zu dieser Version, auf dem Server liegt wohl schon eine neuere`);
  }
}
