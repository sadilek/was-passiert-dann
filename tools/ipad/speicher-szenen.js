// Runs in the page before the game does (tools/ipad/speicher.ts, which puts SZENE and OPT in front) and tells the meter
// what the game is busy with. The names of the phases are what the table shows.
const phase = (name) => webkit.messageHandlers.phase.postMessage(name);
// While the display of the Mac sleeps, WebKit lets the clock of a page tick once a second and asks for no pictures, and then
// nothing grows that does grow on a tablet. A worker keeps its pace.
const wecker = new Map(), uhr = new Worker(URL.createObjectURL(new Blob(['onmessage = ({ data: [nr, ms] }) => setTimeout(() => postMessage(nr), ms)'])));
let weckNr = 0;
uhr.onmessage = ({ data }) => { const f = wecker.get(data); wecker.delete(data); f?.(); };
const nach = (f, ms) => { wecker.set(++weckNr, f); uhr.postMessage([weckNr, ms]); return weckNr; };
window.setTimeout = (f, ms = 0, ...a) => nach(() => f(...a), ms);
window.clearTimeout = (nr) => { wecker.delete(nr); };
const warte = (s) => new Promise((r) => nach(r, s * 1000));
const bis = async (f, s, was) => {
  for (const ende = performance.now() + s * 1000; performance.now() < ende; await warte(0.05)) if (f()) return;
  throw new Error(`${was}: nicht innerhalb von ${s} s`);
};

// Safari 26 on the iPad does not know this kind of picture yet; the WebKit of the Mac does.
if (!OPT.transient) {
  const { TRANSIENT_ATTACHMENT: _, ...rest } = Object.fromEntries(Object.getOwnPropertyNames(GPUTextureUsage).filter((k) => /^[A-Z_]+$/.test(k)).map((k) => [k, GPUTextureUsage[k]]));
  Object.defineProperty(window, 'GPUTextureUsage', { value: rest, configurable: true, writable: true });
}

// With the display asleep nobody calls for new pictures, and what the graphics card does not use for a while no longer counts.
// OPT.takt: milliseconds between two pictures instead of the pace of the display, to see in minutes what takes hours.
const bild = window.requestAnimationFrame.bind(window);
let gerufen = 0;
window.requestAnimationFrame = (f) => {
  let da = false;
  const einmal = (t) => { if (!da) { da = true; f(t); } };
  nach(() => einmal(performance.now()), OPT.takt || (performance.now() - gerufen > 1000 ? 16 : 50));
  return bild((t) => { gerufen = performance.now(); einmal(t); });
};

/** Phases may lie inside each other: the innermost counts, and when it ends the outer one goes on. */
const stapel = [];
let wo = '';
const sag = () => phase(`${wo}${stapel.at(-1)?.name ?? 'Ruhe'}`);
const waehrend = async (name, tu) => {
  const p = { name };
  stapel.push(p);
  sag();
  try {
    return await tu();
  } finally {
    stapel.splice(stapel.indexOf(p), 1);
    sag();
  }
};
const horche = (engine) => {
  const um = (methode, name) => {
    const f = engine[methode];
    engine[methode] = function (...a) { return waehrend(name(...a), () => f.apply(this, a)); };
  };
  um('vorbereiten', () => 'Shader vorbereiten');
  um('load', () => 'Raum laden');
  um('build', () => 'Teile laden');
  um('reveal', () => 'erstes Bild');
  um('recover', () => 'Neuaufbau');
};

async function spiele(g, n) {
  wo = `Level ${n}: `;
  await waehrend('öffnen', () => g.app.openLevel(n));
  await g.engine.ready();
  await warte(OPT.kurz ? 0.5 : 2);
  await waehrend('Lösung aufbauen', async () => { await g.solve(); await g.engine.ready(); });
  if (!OPT.kurz) await waehrend('gebaut', () => warte(1.5));
  await waehrend('Lauf', async () => {
    g.start();
    const ende = performance.now() + (OPT.kurz ? 6000 : 14000);
    while (performance.now() < ende && ['run', 'build'].includes(g.session.phase)) await warte(0.1);
    await warte(OPT.kurz ? 0.3 : 2);
  });
}

// Whoever is here for the first time gets the film, and behind it nothing is drawn. The worst moment is the one in which the
// player enters while the shaders of the other rooms are still being prepared. WebKit takes this script for a click.
if (SZENE === 'film') Object.defineProperty(navigator, 'userActivation', { value: { hasBeenActive: false } });
if (SZENE !== 'film') localStorage.setItem('was-passiert-dann', JSON.stringify({ version: 2, seen: ['vorspann'] }));

const fertig = (e) => { phase('Bildschirmfoto'); document.documentElement.dataset.speicher = e ? `Fehler: ${e.message ?? e}` : 'fertig'; };
phase('Seite startet');

if (SZENE === 'messlauf') {
  const { setItem } = Storage.prototype;
  let zuletzt = '';
  Storage.prototype.setItem = function (k, v) {
    if (k === 'wpd.messlauf') {
      const l = JSON.parse(v), s = l.schritte?.find((x) => x.stand === 'läuft');
      const name = s ? `Level ${s.level}: ${s.gerade ?? 'beginnt'}` : l.vergleich === 'läuft' ? `Vergleich ${l.texturen.length + 1}` : 'zwischendurch';
      if (name !== zuletzt) phase(zuletzt = name);
    }
    return setItem.call(this, k, v);
  };
  bis(() => document.documentElement.dataset.messlauf === 'fertig', 900, 'Messlauf').then(() => fertig(), fertig);
} else (async () => {
  await bis(() => window.__game?.session, 60, 'Spiel');
  const g = window.__game;
  horche(g.engine);
  sag();
  await bis(() => g.ready && document.querySelector('#laden')?.matches('.fertig, .bereit') !== false, 90, 'Titelbild');
  if (SZENE === 'direkt' || sessionStorage.getItem('speicher.verlust')) {
    // WebKit has given the page no second device, and the game has opened the same level again.
    wo = SZENE === 'direkt' ? 'direkt: ' : 'neu geladen: ';
    // `direkt` also sees the camera ride to its end.
    await waehrend('selbes Level', async () => { await g.engine.ready(); await warte(SZENE === 'direkt' ? 10 : 3); });
    return;
  }
  wo = 'Titelbild: ';
  sag();
  if (!['eilig', 'film', 'tagebuch'].includes(SZENE)) {
    // The shaders of all rooms are prepared behind the title.
    await warte(1);
    await bis(() => !stapel.length, 120, 'Shader aller Räume');
    await warte(2);
  }
  if (SZENE === 'kind') return kind(g);
  if (SZENE === 'leck') return leck(g);
  if (SZENE === 'wechsel') {
    // Like „Gerät messen“ and back: every time a new page in the same window. What the old one leaves behind adds up.
    const n = Number(sessionStorage.getItem('speicher.wechsel') ?? 0), url = new URL(location.href);
    await spiele(g, OPT.level[n % OPT.level.length]);
    wo = `Seite ${n + 1}: `;
    await waehrend('in Ruhe', () => warte(4));
    webkit.messageHandlers.aufstellung.postMessage(`Seite ${n + 1}`);
    await warte(1);
    if (n + 1 >= OPT.runden) return;
    sessionStorage.setItem('speicher.wechsel', String(n + 1));
    url.searchParams.set('runde', String(n + 2));
    phase(`Wechsel ${n + 1}`);
    location.replace(url);
    return new Promise(() => {});
  }
  if (SZENE === 'film') {
    await waehrend('Tür', async () => { const t = performance.now() + 3000; await bis(() => stapel.length > 1 || performance.now() > t, 5, 'Shader der anderen Räume'); await warte(1.5); });
    wo = '';
    await waehrend('Vorspann beginnt', async () => { document.querySelector('#laden').click(); await bis(() => g.app.covered, 5, 'Vorspann'); await warte(2); });
    if (stapel.length) console.warn(`beim Vorspann läuft noch: ${stapel.map((x) => x.name)}`);
    await waehrend('Vorspann', () => warte(18));
    await waehrend('Vorspann überspringen', () => { dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); return bis(() => !g.app.covered, 10, 'Ende des Vorspanns'); });
    wo = 'Titelbild danach: ';
    sag();
    await warte(4);
  }
  let bilder = 0;
  const { render } = g.engine;
  g.engine.render = function (dt) { bilder++; render.call(this, dt); };
  for (const n of OPT.level) await spiele(g, n);
  if (OPT.level.length && !bilder) throw new Error('das Spiel hat nichts gezeichnet');
  if (SZENE === 'tagebuch') {
    // Whoever is on the journey and looks something up in the first volume. Everything solved: every page shows all its drawings.
    for (let n = 1; n <= 120; n++) Object.assign(g.app.save.level(n), { solved: true, noHint: true, par: n % 2 === 0 });
    const druecke = (was, i = 0) => document.querySelectorAll(was)[i].click();
    for (const mal of [1, 2]) {
      wo = `Tagebuch ${mal}: `;
      await waehrend('auf', async () => { g.app.openJournal(); await warte(2.5); });
      for (let i = 0; i < 4; i++) await waehrend(`Band ${i % 2 ? 1 : 2}`, async () => { const b = document.querySelectorAll('.band'); (b.length ? b[1 - (i % 2)] : document.querySelector('.anderes')).click(); await warte(2.5); });
      await waehrend('Band 2', async () => { const b = document.querySelectorAll('.band'); (b.length ? b[1] : document.querySelector('.anderes')).click(); await warte(2.5); });
      for (let i = 0; i < 5; i++) await waehrend(`Seite ${i + 2}`, async () => { druecke('.reiter', i + 1); await warte(2); });
      await waehrend('zu', async () => { druecke('.buch > .schliessen'); await warte(2.5); });
    }
  }
  if (SZENE === 'verlust') {
    wo = 'Verlust: ';
    sessionStorage.setItem('speicher.verlust', '1');
    webkit.messageHandlers.verlust.postMessage('');
    await bis(() => g.engine.recovering, 10, 'Verlust');
    await bis(() => !g.engine.recovering, 60, 'Neuaufbau'); // or the page loads again, and then this goes on further up
    await g.engine.ready();
    await warte(3);
  }
  wo = 'Ende: ';
  sag();
  await warte(1);
})().then(() => fertig(), fertig);
