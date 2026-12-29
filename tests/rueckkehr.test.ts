import { beforeEach, describe, expect, it, vi } from 'vitest';

/** Just enough of a browser: two storages, events and a page that can be reloaded. */
function browser() {
  const lager = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
  };
  const seite = new EventTarget(), skript = { src: 'https://spiel.test/assets/index-A.js' };
  const dokument = Object.assign(new EventTarget(), { hidden: false, querySelector: () => skript });
  vi.stubGlobal('sessionStorage', lager());
  vi.stubGlobal('localStorage', lager());
  vi.stubGlobal('addEventListener', seite.addEventListener.bind(seite));
  vi.stubGlobal('document', dokument);
  vi.stubGlobal('location', { reload: () => seite.dispatchEvent(new Event('pagehide')) });
  return { seite, dokument, skript };
}
/** A page that starts anew knows nothing but what is in the storages. */
async function start() {
  vi.resetModules();
  return import('../src/app/rueckkehr.ts');
}

describe('Rückkehr nach einem Absturz', () => {
  beforeEach(() => vi.unstubAllGlobals());

  it('beginnt nach gewolltem Neuladen auf dem Titelbild', async () => {
    const { seite } = browser();
    const a = await start();
    expect(a.zurueck()).toBeNull();
    a.hier(7);
    seite.dispatchEvent(new Event('pagehide'));
    expect((await start()).zurueck()).toBeNull();
  });

  it('führt ins selbe Level zurück, wenn das Spiel sich neu lädt', async () => {
    browser();
    const a = await start();
    a.zurueck();
    a.hier(12);
    a.neuLaden();
    const b = await start();
    expect(b.zurueck()).toBe(12);
    expect(b.sparstufe()).toBe(0);
  });

  it('wird erst beim zweiten Rauswurf sparsamer', async () => {
    browser();
    for (const stufe of [0, 1, 2, 2]) {
      const a = await start();
      a.zurueck();
      a.hier(0);
      const b = await start(); // no pagehide: the system has thrown the page out
      expect(b.zurueck()).toBe(0);
      expect(b.sparstufe()).toBe(stufe);
    }
    expect((await start()).sparstufe(Date.now() + 4 * 24 * 3600_000)).toBe(0);
  });

  it('beginnt mit einer neuen Fassung wieder mit dem vollen Bild', async () => {
    const { skript } = browser();
    const a = await start();
    for (let i = 0; i < 3; i++) a.verloren();
    expect(a.sparstufe()).toBe(2);
    skript.src = 'https://spiel.test/assets/index-B.js';
    const b = await start();
    expect(b.sparstufe()).toBe(0);
    b.verloren();
    expect(b.sparstufe()).toBe(0);
    b.verloren();
    expect(b.sparstufe()).toBe(1);
  });

  it('vergisst Verluste, die sich noch keiner Fassung zuordnen lassen', async () => {
    browser();
    localStorage.setItem('wpd.verlust', JSON.stringify({ stufe: 2, zuletzt: Date.now() }));
    expect((await start()).sparstufe()).toBe(0);
  });

  it('misst immer das volle Bild und merkt sich dabei nichts', async () => {
    browser();
    const a = await start();
    a.verloren();
    a.verloren();
    a.immerVoll();
    a.verloren();
    expect([a.sparstufe(), a.gemerkteStufe()]).toEqual([0, 1]);
  });

  it('zählt eine im Hintergrund weggeräumte Seite nicht', async () => {
    const { dokument } = browser();
    for (let i = 0; i < 3; i++) {
      const a = await start();
      a.zurueck();
      a.hier(3);
      dokument.hidden = true;
      dokument.dispatchEvent(new Event('visibilitychange'));
      dokument.hidden = false;
    }
    const b = await start();
    expect(b.zurueck()).toBe(3);
    expect(b.sparstufe()).toBe(0);
  });
});
