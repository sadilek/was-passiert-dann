import { beforeEach, describe, expect, it, vi } from 'vitest';

/** Two storages, a page that can be hidden and left, and a computer at home that takes notes. */
function browser(host = 'spiel.test') {
  const lager = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
  };
  const seite = new EventTarget(), dokument = Object.assign(new EventTarget(), { hidden: false, querySelector: () => ({ src: 'https://spiel.test/assets/index-A.js' }) });
  const post: { an: string; bericht: Record<string, unknown> & { schritte: [number, string][] } }[] = [];
  vi.stubGlobal('sessionStorage', lager());
  vi.stubGlobal('localStorage', lager());
  vi.stubGlobal('addEventListener', seite.addEventListener.bind(seite));
  vi.stubGlobal('document', dokument);
  vi.stubGlobal('location', { href: `https://${host}/`, hostname: host });
  vi.stubGlobal('navigator', { userAgent: 'iPad' });
  vi.stubGlobal('fetch', (an: URL, o: { body: string }) => {
    post.push({ an: String(an), bericht: JSON.parse(o.body) });
    return Promise.resolve();
  });
  return { seite, dokument, post };
}
async function start() {
  vi.resetModules();
  const m = await import('../src/app/vorfall.ts');
  m.beginneSpur();
  return m;
}

describe('Unfallprotokoll', () => {
  beforeEach(() => vi.unstubAllGlobals());

  it('eine Seite, die sich verabschiedet hat oder im Hintergrund lag, ist kein Unfall', async () => {
    const { seite, dokument, post } = browser();
    await start();
    seite.dispatchEvent(new Event('pagehide'));
    await start();
    dokument.hidden = true;
    dokument.dispatchEvent(new Event('visibilitychange'));
    dokument.hidden = false;
    await start();
    expect(post).toEqual([]);
  });

  it('eine Seite, die mitten im Spiel weg war, meldet beim nächsten Start ihre letzten Schritte, nur an den eigenen Server', async () => {
    const { post } = browser();
    const a = await start();
    a.spur('Level 9, kueche');
    a.spur('Tagebuch auf');
    await start();
    expect(post).toHaveLength(1);
    expect(post[0]!.an).toBe('https://spiel.test/messung');
    expect(post[0]!.bericht['vorfall']).toBe('Seite war plötzlich weg');
    expect(post[0]!.bericht['fassung']).toBe('index-A.js');
    expect(post[0]!.bericht.schritte.map((s) => s[1])).toEqual(['Level 9, kueche', 'Tagebuch auf']);
  });

  it('auf einer öffentlichen Seite wird nichts gemerkt und nichts gesendet', async () => {
    const { post } = browser('sadilek.github.io');
    const a = await start();
    a.spur('Level 9, kueche');
    await a.vorfall('Grafik verloren');
    await start();
    expect(post).toEqual([]);
    expect(localStorage.getItem('wpd.spur')).toBeNull();
  });

  it('bleibt klein: höchstens 40 Schritte und zwanzig Meldungen am Tag', async () => {
    const { post } = browser();
    const a = await start();
    for (let i = 0; i < 100; i++) a.spur(`Schritt ${i}`);
    for (let i = 0; i < 30; i++) await a.vorfall('Grafik verloren', { meldung: 'x' });
    expect(post).toHaveLength(20);
    expect(post[0]!.bericht.schritte).toHaveLength(40);
    expect(post[0]!.bericht.schritte.at(-1)![1]).toBe('Schritt 99');
  });
});
