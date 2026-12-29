/** The whole check of tools/ipad.ts: starts, plays a level by touch, restarts without a network, runs the measurement. */
export interface Werkzeug {
  js<T = unknown>(code: string, sekunden?: number): Promise<T>;
  bild(name: string): Promise<string>;
  adresse(url: string): Promise<void>;
  warte(code: string, sekunden: number, was: string): Promise<void>;
  pause(s: number): Promise<unknown>;
  finger(a: { was: string; [k: string]: unknown }): Promise<unknown>;
  oeffne(name: 'duo' | 'ipad'): Promise<void>;
  schliesse(): Promise<void>;
  schluss(code?: number): Promise<void>;
  spielAn(): Promise<void>;
  spielAus(): Promise<void>;
  anfragen: string[];
  meldungen: string[];
  URL0: string;
  nur: 'duo' | 'ipad' | '';
}

export async function pruefung(w: Werkzeug): Promise<void> {
  const ergebnisse: [string, boolean, string][] = [];
  const pruefe = async (was: string, f: () => Promise<string | void>) => {
    try {
      ergebnisse.push([was, true, (await f()) ?? '']);
    } catch (e) {
      ergebnisse.push([was, false, (e as Error).message]);
    }
    const [name, ok, text] = ergebnisse.at(-1)!;
    console.log(`${ok ? 'ok    ' : 'FEHLER'} ${name}${text ? `: ${text}` : ''}`);
  };
  // `duo` only when asked for: it does not turn, so the game shows „Bitte drehen“ there.
  for (const name of ['ipad', 'duo'] as const) {
    if (name !== (w.nur || 'ipad')) continue;
    await w.oeffne(name);
    await szenario(w, name, pruefe);
    await w.schliesse();
  }
  const fehler = ergebnisse.filter((e) => !e[1]).length;
  console.log(fehler ? `${fehler} von ${ergebnisse.length} Prüfungen fehlgeschlagen` : `Alle ${ergebnisse.length} Prüfungen bestanden`);
  await w.schluss(fehler ? 1 : 0);
}

async function szenario(w: Werkzeug, name: string, pruefe: (was: string, f: () => Promise<string | void>) => Promise<void>): Promise<void> {
  const { js, bild, warte, pause, finger, URL0 } = w;
  const titel = 'window.__game?.ready && !document.querySelector("#laden:not(.fertig)")';
  const bereit = `${titel} && !__game.app.busy && document.querySelector(".teile .teil")`;
  const oeffne = async (frage: string) => {
    await w.adresse(`${URL0}?dev&ui=1&stumm${frage}`);
    await pause(2);
  };

  // The very first start as a player sees it. The file before that only opens Safari.
  await w.adresse(`${URL0}dateien.json`);
  await pause(6);
  // Only turns while an app is in front that can turn; the system sometimes ignores the first time.
  for (let i = 0; i < 3; i++) {
    await finger({ was: 'drehen', quer: false });
    await finger({ was: 'drehen', quer: true });
    await pause(2);
    const [b, h] = (await finger({ was: 'groesse' })) as [number, number];
    if (b > h) break;
  }
  await w.adresse(`${URL0}?stumm`);
  await pruefe(`${name}: erster Start, Haus aufschließen`, async () => {
    await warte('document.querySelector("#laden.einrichten .zimmer li")', 60, 'Seite zum Einrichten');
    await bild(`${name}-einrichten`);
    await warte('document.querySelector("#laden.einrichten.bereit button")', 300, 'Eintreten');
    const zimmer = await js<string>('[...document.querySelectorAll("#laden .zimmer li")].map((l) => l.textContent + (l.matches(".offen") ? " offen" : "")).join(", ")');
    await bild(`${name}-eintreten`);
    await js('document.querySelector("#laden button").click()');
    await warte('!document.querySelector("#laden:not(.fertig)")', 30, 'Titelbild');
    return zimmer;
  });
  await oeffne('');
  await pruefe(`${name}: Titelbild`, async () => {
    await warte(titel, 180, 'Titelbild');
    await pause(4);
    return bild(`${name}-titel`);
  });
  await pruefe(`${name}: Schriften mit Umlauten und ß`, () => js<string>(`(async () => {
    await document.fonts.ready;
    const c = document.createElement('canvas').getContext('2d'), breite = (f, t) => (c.font = '40px ' + f, c.measureText(t).width), da = [];
    for (const f of new Set([...document.fonts].map((f) => f.family.replace(/"/g, '')))) {
      await document.fonts.load('40px "' + f + '"', 'Äpfel ß „Öl“');
      // Same width as with a fallback that is quite different: the letter is not in the font.
      for (const z of 'ÄÖÜäöüß„“–') if (breite('"' + f + '", monospace', z) === breite('monospace', z) && breite('"' + f + '", serif', z) === breite('serif', z)) throw new Error(f + ' fehlt ' + z);
      da.push(f);
    }
    return da.join(', ');
  })()`));
  await pruefe(`${name}: Vorrat vollständig`, async () => {
    await js('navigator.serviceWorker.ready.then(() => true)', 30);
    await warte(`(await caches.open((await caches.keys()).find((k) => k.startsWith('wpd ')))).match(new URL('__inhalt/fertig', document.baseURI))`, 300, 'Vorrat');
    return js<string>(`navigator.storage.estimate().then((e) => Math.round(e.usage / 1e6) + ' MB belegt')`, 60);
  });

  // Screen points of the driver ↔ CSS pixels of the page, measured with one touch.
  let dx = 0, dy = 0;
  const eiche = async () => {
    // The driver may still report the upright size after a turn; the page is always wide here.
    const wh = (await finger({ was: 'groesse' })) as [number, number], b = Math.max(...wh), h = Math.min(...wh);
    // A touch gets lost now and then, for instance while Safari still moves its bars.
    for (let i = 1; ; i++) {
      await js(`(window.__tipp = null, addEventListener('pointerdown', (e) => { window.__tipp = [e.clientX, e.clientY]; e.stopPropagation(); }, { capture: true, once: true }), 1)`);
      await finger({ was: 'tippen', x: b / 2, y: h * 0.6 });
      try {
        await warte('window.__tipp', 20, 'Berührung');
        break;
      } catch (e) {
        await bild(`${name}-keine-beruehrung`);
        if (i === 4) throw e;
      }
    }
    const [x, y] = await js<[number, number]>('window.__tipp');
    [dx, dy] = [b / 2 - x, h * 0.6 - y];
  };
  type P = [number, number];
  const tippe = ([x, y]: P) => finger({ was: 'tippen', x: x + dx, y: y + dy });
  const mitte = (wahl: string) => js<P>(`(() => { const r = ${wahl}.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
  /** Places the parts of the solution one by one with taps, turns them with the buttons, starts the machine. */
  const spiele = async (n: number, wo: string): Promise<string> => {
    await warte(bereit, 180, `Level ${n}`);
    await pause(3);
    await js('(__game.session.clear(), 1)'); // what was built the last time is kept
    await eiche();
    const loesung = await js<{ x: number; y: number; z: number; yaw: number; slot: number }[]>(`(() => { const l = __game.session.level;
      return l.solution.map((s) => ({ ...s, slot: l.inventory.findIndex((i) => i.part === s.part && Object.entries(i.params ?? {}).every(([k, v]) => (s.params ?? {})[k] === v)) })); })()`);
    for (const s of loesung) {
      await tippe(await mitte(`document.querySelectorAll('.teile .teil')[${s.slot}]`));
      await pause(0.4);
      await tippe(await js<P>(`__game.pixel(${s.x}, ${s.y}, ${s.z})`));
      await pause(0.4);
      const drehung = () => js<number>(`(() => { const q = __game.session.placements.find((q) => q.id === __game.app.editor.selected); if (!q) throw new Error('kein Teil gesetzt'); return (((${s.yaw} - q.yaw) % 360) + 360) % 360; })()`);
      for (let i = 0; i < 24 && (await drehung()) !== 0; i++) await tippe(await mitte(`[...document.querySelectorAll('.schild button')].find((b) => /Links herum/.test(b.ariaLabel ?? b.textContent))`));
    }
    await bild(`${wo}-aufgebaut`);
    await tippe(await mitte(`[...document.querySelectorAll('button')].find((b) => b.getClientRects().length && b.textContent.trim() === 'Start')`));
    await warte('__game.session.phase === "won"', 60, 'Gewonnen');
    await pause(3);
    return bild(`${wo}-gewonnen`);
  };
  await pruefe(`${name}: Level 1 mit Fingern`, async () => {
    await oeffne('&level=1');
    return spiele(1, `${name}-level1`);
  });

  w.anfragen.length = 0;
  await w.spielAus();
  await pruefe(`${name}: ohne Netz neu gestartet und Level 1 gespielt`, async () => {
    await oeffne('&level=1&n=2');
    return spiele(1, `${name}-ohne-netz`);
  });
  await w.spielAn();

  await pruefe(`${name}: Ton (WebM/Opus)`, () => js<string>(`(async () => {
    const f = Object.keys((await (await fetch('dateien.json')).json()).dateien).filter((f) => f.startsWith('audio/') && f.endsWith('.webm'));
    const c = new OfflineAudioContext(2, 48000, 48000);
    for (const x of f.slice(0, 40)) { const b = await c.decodeAudioData(await (await fetch(x)).arrayBuffer()); if (!(b.duration > 0.01)) throw new Error(x + ' ist leer'); }
    return Math.min(40, f.length) + ' von ' + f.length + ' Dateien entpackt';
  })()`, 120));

  await pruefe(`${name}: Messlauf`, async () => {
    await w.adresse(`${URL0}?messlauf=neu&stumm`);
    await pause(5);
    await warte('document.documentElement.dataset.messlauf === "fertig"', 900, 'Messlauf');
    const l = await js<{ schritte: { welt: string; stand: string; laden?: number; wechsel?: number; notiz: string[]; anteile?: Record<string, Record<string, number>> }[]; fehler: string[] }>('JSON.parse(localStorage.getItem("wpd.messlauf"))');
    await bild(`${name}-messlauf`);
    for (const s of l.schritte) for (const [was, t] of Object.entries(s.anteile ?? {})) {
      console.log(`         ${s.welt}, ${was}: ${Object.entries(t).filter(([, v]) => v > 0.05).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', ')}`);
    }
    const schlecht = l.schritte.filter((s) => s.stand !== 'fertig' || s.notiz.some((n) => !/Testraum/.test(n)));
    const echt = l.fehler.filter((f) => !/kein Adapter/.test(f)); // no simulator has WebGPU
    if (schlecht.length || echt.length) throw new Error([...echt, ...schlecht.map((s) => `${s.welt} ${s.stand}: ${s.notiz.join('; ')}`)].join(' | '));
    return l.schritte.map((s) => `${s.welt} ${s.laden?.toFixed(1)}/${s.wechsel?.toFixed(1)} s`).join(', ');
  });
  const schlimm = [...new Set(w.meldungen.filter((m) => /^(error|warn|Fehler)/.test(m) && !/WebGPU is not available/.test(m)))];
  await pruefe(`${name}: keine Meldung in der Konsole`, async () => {
    if (schlimm.length) throw new Error(`${schlimm.length}: ${schlimm.slice(0, 4).map((m) => m.slice(0, 200)).join(' | ')}`);
  });
}
