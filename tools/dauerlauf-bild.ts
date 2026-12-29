/**
 * Draws the values of an endurance run over time, one small chart per value, next to its JSON:
 *   npx tsx tools/dauerlauf-bild.ts .shots/render/dauer/alle.json     → alle.html, alle.png
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import type { Browser } from 'playwright-core';

type Zeile = Record<string, number | string>;
interface Lauf { szene: string; zeilen: Zeile[]; verlauf: Zeile[]; tot?: string; ausgabe?: string }

/** Key, title, unit; `verlauf` holds what is measured every second instead of after every step. */
const WERTE: [string, string, string, 'verlauf'?][] = [
  ['seite', 'Speicher der Seite', 'MiB', 'verlauf'], ['grafik', 'Speicher des Grafikprozesses', 'MiB', 'verlauf'],
  ['heapMB', 'JavaScript-Speicher nach dem Aufräumen', 'MB'], ['wasmBytes', 'Speicher der Physik (WASM)', 'MB'],
  ['puffer', 'Puffer der Grafikkarte', ''], ['texturen', 'Texturen der Grafikkarte', ''],
  ['zeichenobjekte', 'Vorbereitete Zeichenobjekte', ''], ['bindegruppen', 'Bindegruppen', ''],
  ['geometrien', 'Geometrien', ''], ['threePipelines', 'Pipelines', ''],
  ['physikwelten', 'Physikwelten', ''], ['stau', 'Unfertige Abgaben an die Grafikkarte, Höchstwert', ''],
];

const B = 560, H = 150, L = 52, R = 70, O = 10, U = 24;
const zahl = (n: number): string => n.toLocaleString('de-DE', { maximumFractionDigits: n < 100 && !Number.isInteger(n) ? 1 : 0 });

/** A round number at least as big as `n`. */
function rund(n: number): number {
  const p = 10 ** Math.floor(Math.log10(Math.max(n, 1)));
  return [1, 1.5, 2, 3, 4, 5, 6, 8, 10].map((f) => f * p).find((v) => v >= n)!;
}

function kurve(lauf: Lauf, [key, titel, einheit, art]: (typeof WERTE)[number]): string {
  const ende = Math.max(...lauf.zeilen.map((z) => Number(z['s'])), ...lauf.verlauf.map((z) => Number(z['s'])));
  const mal = key === 'wasmBytes' ? 1e-6 : 1;
  const punkte = (art ? lauf.verlauf : lauf.zeilen).filter((z) => !art || Number(z[key]) > 0).map((z) => [Number(z['s']), Number(z[key] ?? 0) * mal] as const);
  if (!punkte.length) return '';
  const oben = rund(Math.max(...punkte.map((p) => p[1]))), x = (s: number): number => L + (s / ende) * (B - L - R), y = (v: number): number => H - U - (v / oben) * (H - U - O);
  const weg = punkte.map(([s, v], i) => `${i ? 'L' : 'M'}${x(s).toFixed(1)} ${y(v).toFixed(1)}`).join('');
  const linien = [0, 0.5, 1].map((f) => `<path class="netz" d="M${L} ${y(oben * f)}H${B - R}"/><text x="${L - 7}" y="${y(oben * f) + 4}" text-anchor="end">${zahl(oben * f)}</text>`).join('');
  const schritt = [1, 2, 5, 10, 20].find((m) => ende / 60 / m <= 8)!;
  const zeiten = Array.from({ length: Math.floor(ende / 60 / schritt) + 1 }, (_, i) => `<text x="${x(i * schritt * 60)}" y="${H - 6}" text-anchor="middle">${i * schritt}${i ? '' : ' min'}</text>`).join('');
  // Where one round ends and the next begins.
  const wechsel = lauf.zeilen.filter((z, i) => i && /^(\d+)\. Runde, Titelbild/.test(String(z['name'])) && i < lauf.zeilen.length - 1).map((z) => `<path class="runde" d="M${x(Number(z['s']))} ${O}V${H - U}"/>`).join('');
  const letzter = punkte.at(-1)!;
  return `<figure><figcaption>${titel}${einheit ? ` <span>${einheit}</span>` : ''}</figcaption><svg viewBox="0 0 ${B} ${H}">${linien}${zeiten}${wechsel}<path class="kurve" d="${weg}"/><circle cx="${x(letzter[0])}" cy="${y(letzter[1])}" r="4"/><text class="wert" x="${x(letzter[0]) + 9}" y="${y(letzter[1]) + 4}">${zahl(letzter[1])}</text></svg></figure>`;
}

export async function bild(datei: string, browser: Browser): Promise<string> {
  const lauf = JSON.parse(readFileSync(datei, 'utf8')) as Lauf;
  const minuten = zahl(Math.round(Number(lauf.verlauf.at(-1)?.['s'] ?? 0) / 6) / 10);
  const html = `<!doctype html><html lang="de"><meta charset="utf-8"><title>Dauerlauf „${lauf.szene}“</title><style>
body { margin: 0; padding: 28px 32px; background: #fff; color: #191919; font: 15px/1.4 system-ui, sans-serif; width: 1180px; }
h1 { font-size: 21px; margin: 0 0 2px; } p { margin: 0 0 18px; color: #666; }
main { display: grid; grid-template-columns: 1fr 1fr; gap: 18px 36px; } figure { margin: 0; } figcaption { font-weight: 600; } span { color: #666; font-weight: 400; }
svg { display: block; width: 100%; } text { font-size: 12px; fill: #666; font-variant-numeric: tabular-nums; } .wert { fill: #191919; font-weight: 600; font-size: 13px; }
.netz { stroke: #e7e7e7; } .runde { stroke: #9c9c9c; stroke-dasharray: 3 3; } .kurve { fill: none; stroke: #257de0; stroke-width: 2; stroke-linejoin: round; } circle { fill: #257de0; stroke: #fff; stroke-width: 2; }
</style><h1>Dauerlauf „${lauf.szene}“: ${minuten} Minuten in einer Seite${lauf.tot ? `, ${lauf.tot}` : ''}</h1><p>${lauf.ausgabe ?? ''} Prozessspeicher einmal in der Sekunde, alles andere nach jedem Schritt und nach erzwungenem Aufräumen. Gestrichelt: Beginn der nächsten Runde.</p>
<main>${WERTE.map((w) => kurve(lauf, w)).join('')}</main></html>`;
  const seite = datei.replace(/\.json$/, '.html'), png = datei.replace(/\.json$/, '.png');
  writeFileSync(seite, html);
  const page = await browser.newPage({ viewport: { width: 1244, height: 800 }, deviceScaleFactor: 1.5 });
  await page.goto(pathToFileURL(seite).href);
  await page.screenshot({ path: png, fullPage: true });
  await page.close();
  return png;
}

if (process.argv[1]?.endsWith('dauerlauf-bild.ts')) {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  for (const datei of process.argv.slice(2)) console.log(await bild(resolve(datei), browser));
  await browser.close();
}
