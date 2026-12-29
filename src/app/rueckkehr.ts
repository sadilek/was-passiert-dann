/**
 * What happens when the system takes the graphics away from the game or throws the whole page out, as a tablet does when
 * memory runs out or a job takes too long: the player comes back to the very level, and a device on which that happens
 * twice gets a more modest picture from then on.
 */

/** Where the player is: a level, 0 = building freely, null = title page. */
type Ort = number | null;

const HIER = 'wpd.hier', GEWOLLT = 'wpd.hier.gewollt', VERDECKT = 'wpd.hier.verdeckt', VERLUST = 'wpd.verlust';
/** Two losses within this time are no coincidence. */
const NAH = 15 * 60_000;
/** After this time the full picture gets another chance. */
const VERGESSEN = 3 * 24 * 3600_000;

interface Verlust { stufe: number; zuletzt: number; /** See fassung(). */ in: string }

export const lies = <T>(s: () => Storage, key: string): T | null => {
  try {
    return JSON.parse(s().getItem(key) ?? 'null') as T | null;
  } catch {
    return null;
  }
};
export const merke = (s: () => Storage, key: string, v: unknown): void => {
  try {
    v === null ? s().removeItem(key) : s().setItem(key, JSON.stringify(v));
  } catch {
    // Private mode: then the game starts on the title page.
  }
};
const tab = () => sessionStorage, geraet = () => localStorage;
export const geraetLager = geraet;

export const hier = (ort: Ort): void => merke(tab, HIER, ort);

/** Call once at the start: the place the player was thrown out of, or null after an ordinary start. */
export function zurueck(): Ort {
  const ort = lies<number>(tab, HIER);
  hier(null);
  // Whoever leaves or reloads the page on purpose starts on the title page.
  addEventListener('pagehide', () => {
    if (!wirft) hier(null);
  });
  // Nobody has announced this restart. In the background the system clears away every page sooner or later; that is no loss.
  if (ort !== null && !lies<boolean>(tab, GEWOLLT) && !lies<boolean>(tab, VERDECKT)) verloren();
  merke(tab, GEWOLLT, null);
  merke(tab, VERDECKT, null);
  document.addEventListener('visibilitychange', () => merke(tab, VERDECKT, document.hidden || null));
  return ort;
}

let wirft = false;
/** Reloads the page and comes back to the same level. */
export function neuLaden(): void {
  wirft = true;
  merke(tab, GEWOLLT, true);
  location.reload();
}

/** Which program is running, by the name of its first file: every change of the code changes it. */
export const fassung = (): string => document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.src.split('/').pop() ?? '';

/** What a version has lost says nothing about the next one: that one may just have cured it. */
const verlust = (jetzt: number): Verlust | null => {
  const v = lies<Verlust>(geraet, VERLUST);
  return v && v.in === fassung() && jetzt - v.zuletzt < VERGESSEN ? v : null;
};

let messung = false;
/** The test run measures the full picture, whatever happened before, and what it loses does not make the game more modest. */
export const immerVoll = (): void => { messung = true; };

/** Counts a loss of the graphics. */
export function verloren(jetzt = Date.now()): void {
  if (messung) return;
  const v = verlust(jetzt);
  merke(geraet, VERLUST, { stufe: !v ? 0 : jetzt - v.zuletzt < NAH ? Math.min(2, v.stufe + 1) : v.stufe, zuletzt: jetzt, in: fassung() } satisfies Verlust);
}

/** 0 = full picture, 1 and 2 = more modest, see Engine.settingsFor(). */
export const sparstufe = (jetzt = Date.now()): number => (messung ? 0 : gemerkteStufe(jetzt));

/** The same for the game, also during the test run. */
export const gemerkteStufe = (jetzt = Date.now()): number => verlust(jetzt)?.stufe ?? 0;

/**
 * A precaution, never seen to be needed: if there is no graphics card at the very first question, for instance right after
 * the system took it away, three would take WebGL for good. So whoever starts the engine gives it a few seconds first.
 */
export async function karteDa(sekunden = 4): Promise<void> {
  const gpu = (navigator as { gpu?: { requestAdapter(): Promise<object | null> } }).gpu;
  if (!gpu) return;
  for (const bis = performance.now() + sekunden * 1000; performance.now() < bis;) {
    if (await gpu.requestAdapter().catch(() => null)) return;
    await new Promise((r) => setTimeout(r, 150));
  }
}
