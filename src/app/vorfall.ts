/**
 * What happened before the system took the graphics or the whole page away. The game notes the last steps of the player
 * and, when something has gone wrong, sends them to the computer it came from (tools/heimnetz.ts puts them next to the
 * results of the test run). Nothing else and nobody else: no names, no saved game, never another server. On a public page
 * nothing is noted and nothing is sent.
 */
import { fassung, geraetLager, lies, merke } from './rueckkehr.ts';
import { zuhause } from './zuhause.ts';

/** [seconds since the page was opened, what] */
type Schritt = [number, string];
interface Spur { in: string; /** When the page was opened. */ von: number; /** The page is in the background, or said good-bye. */ weg: boolean; schritte: Schritt[] }

const SPUR = 'wpd.spur', GEMELDET = 'wpd.vorfaelle';
const LAENGE = 40, AM_TAG = 20;
let spurJetzt: Spur | null = null;

const sichern = (): void => { if (spurJetzt) merke(geraetLager, SPUR, spurJetzt); };

/** Notes a step: a level opened, a page turned. Cheap, but not for every frame. */
export function spur(was: string): void {
  if (!spurJetzt) return;
  spurJetzt.schritte.push([Math.round((Date.now() - spurJetzt.von) / 100) / 10, was]);
  spurJetzt.schritte.splice(0, spurJetzt.schritte.length - LAENGE);
  sichern();
}

/** Tells the computer at home. Silent if there is none, and never more than twenty a day. */
export async function vorfall(art: string, dazu: Record<string, unknown> = {}, s: Spur | null = spurJetzt): Promise<void> {
  if (!s) return;
  const tag = new Date().toLocaleDateString('sv-SE'), bisher = lies<{ tag: string; n: number }>(geraetLager, GEMELDET);
  const n = bisher?.tag === tag ? bisher.n : 0;
  if (n >= AM_TAG) return;
  merke(geraetLager, GEMELDET, { tag, n: n + 1 });
  const bericht = { vorfall: art, um: new Date().toISOString(), fassung: s.in, geoeffnet: new Date(s.von).toISOString(), geraet: navigator.userAgent, ...dazu, schritte: s.schritte };
  await fetch(new URL('messung', new URL(import.meta.env.BASE_URL, location.href)), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(bericht), keepalive: true }).catch(() => null);
}

/** Call once at the start. A page that was in front and never said good-bye has been thrown out. */
export function beginneSpur(): void {
  if (!zuhause()) return;
  const alt = lies<Spur>(geraetLager, SPUR);
  if (alt && !alt.weg) void vorfall('Seite war plötzlich weg', {}, alt);
  spurJetzt = { in: fassung(), von: Date.now(), weg: document.hidden, schritte: [] };
  sichern();
  const weg = (w: boolean, was: string) => {
    spurJetzt!.weg = w;
    spur(was);
  };
  addEventListener('pagehide', () => weg(true, 'Seite verlassen'));
  document.addEventListener('visibilitychange', () => weg(document.hidden, document.hidden ? 'im Hintergrund' : 'wieder vorn'));
}
