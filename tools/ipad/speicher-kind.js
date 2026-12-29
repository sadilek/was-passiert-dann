// The scene „kind“ of tools/ipad/speicher.ts: a child plays level after level for OPT.minuten, with its fingers, and mostly
// builds. Runs in the page after speicher-szenen.js has set up `phase`, `warte` and `bis`. The same seed plays the same game.
let saat = 7;
const zufall = () => { saat = (saat * 1103515245 + 12345) % 2147483648; return saat / 2147483648; };
const zwischen = (a, b) => a + (b - a) * zufall();
const eins = (l) => l[Math.floor(zufall() * l.length)];
/** What the child has done, to do it again if the game stumbles over it: seconds, what, where. */
const protokoll = [];
const merke = (...was) => { protokoll.push([(performance.now() / 1000).toFixed(2), ...was].join(' ')); if (protokoll.length > 60) protokoll.shift(); };
addEventListener('error', () => console.warn(`Protokoll bis zum Fehler: ${protokoll.join(' | ')}`));
const bildchen = () => new Promise((r) => requestAnimationFrame(r));

// Pointers made by a script cannot be captured, so capturing is done by hand.
const halter = new Map();
Element.prototype.setPointerCapture = function (id) { halter.set(id, this); };
Element.prototype.hasPointerCapture = function (id) { return halter.get(id) === this; };
Element.prototype.releasePointerCapture = function (id) {
  if (!halter.delete(id)) return;
  this.dispatchEvent(new PointerEvent('lostpointercapture', { pointerId: id, pointerType: 'touch', bubbles: true }));
};
class Finger {
  constructor(id = 11) { this.id = id; }
  sende(type) {
    (halter.get(this.id) ?? this.ziel).dispatchEvent(new PointerEvent(type, { pointerId: this.id, pointerType: 'touch', isPrimary: this.id === 11, clientX: this.x, clientY: this.y,
      button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1, bubbles: true, cancelable: true, composed: true }));
  }
  runter(x, y) {
    Object.assign(this, { x, y, ziel: document.elementFromPoint(x, y) ?? document.querySelector('#view') });
    this.sende('pointerdown');
  }
  zu(x, y) { Object.assign(this, { x, y }); this.sende('pointermove'); }
  hoch() {
    this.sende('pointerup');
    halter.get(this.id)?.releasePointerCapture(this.id);
  }
  /** A finger does not go in a straight line, and not evenly. */
  async zieh(von, nach, ms = zwischen(350, 1100)) {
    merke('zieht', von.map(Math.round), 'nach', nach.map(Math.round), `in ${Math.round(ms)} ms`);
    this.runter(...von);
    if (this.ziel.closest('.teile')) { // sideways would roll the shelf
      await bildchen();
      von = [von[0], von[1] - 40];
      this.zu(...von);
    }
    const bogen = zwischen(-40, 40), t0 = performance.now();
    for (let f = 0; f < 1;) {
      await bildchen();
      f = Math.min(1, (performance.now() - t0) / ms);
      const g = f * f * (3 - 2 * f);
      this.zu(von[0] + (nach[0] - von[0]) * g + Math.sin(f * Math.PI) * bogen, von[1] + (nach[1] - von[1]) * g);
    }
    await warte(0.08);
    this.hoch();
  }
}
const mitte = (el) => { const r = el.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; };
const sichtbar = (el) => el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
const knopf = (hinweis) => [...document.querySelectorAll(`[data-hint="${hinweis}"]`)].find(sichtbar);
async function tippe(el) {
  if (!sichtbar(el)) return false;
  merke('tippt auf', el.dataset.hint ?? el.className);
  const f = new Finger();
  f.runter(...mitte(el));
  await warte(0.07);
  f.hoch();
  el.click();
  return true;
}

async function kind(g) {
  const { session, app } = g, f = new Finger();
  const teile = () => session.placements, fach = () => app.tray.entries.filter((e) => e.left > 0);
  const leiste = () => [...document.querySelectorAll('.teile .teil')];
  const fertigGebaut = () => bis(() => !app.busy && !app.touring && !g.engine.recovering, 60, 'Level');
  /** Often where it belongs, sometimes anywhere. */
  const platz = (teil) => {
    const l = session.level.solution.filter((s) => s.part === teil), s = l.length && zufall() < 0.6 ? eins(l) : null;
    return s ? [s.x + zwischen(-0.05, 0.05), s.y ?? 0, s.z + zwischen(-0.05, 0.05)] : [zwischen(-1, 1), 0, zwischen(-0.5, 0.5)];
  };
  const TUN = {
    async setzen() {
      const e = fach();
      if (!e.length) return;
      const was = eins(e), [x, y] = g.pixel(...platz(was.item.part));
      const el = leiste()[app.tray.entries.indexOf(was)];
      el.scrollIntoView({ block: 'nearest', inline: 'center' });
      await warte(0.1);
      await f.zieh(mitte(el), [x, y + 64]);
    },
    async verschieben() {
      if (!teile().length) return;
      const p = eins(teile()), [x, y] = g.pixel(...platz(p.part));
      await f.zieh(g.where(p.id), [x, y + 40]);
    },
    async drehen() {
      if (!teile().length) return;
      const p = eins(teile()), [x, y] = g.where(p.id);
      f.runter(x, y);
      await warte(0.07);
      f.hoch();
      await warte(0.3);
      for (let i = Math.ceil(zwischen(0, 4)); i > 0; i--) {
        await tippe(knopf(eins(['Links herum drehen', 'Rechts herum drehen', 'Höher', 'Tiefer'])));
        await warte(0.2);
      }
    },
    async zuruecklegen() {
      if (teile().length) await f.zieh(g.where(eins(teile()).id), mitte(document.querySelector('.teile')));
    },
    async rueckgaengig() { await tippe(knopf(eins(['Rückgängig', 'Rückgängig', 'Wiederholen']))); },
    async drehBlick() {
      const [x, y] = [innerWidth * zwischen(0.3, 0.7), innerHeight * zwischen(0.25, 0.4)];
      await f.zieh([x, y], [x + zwischen(-300, 300), y + zwischen(-60, 120)]);
    },
    async zoom() {
      const z = new Finger(12), [x, y] = [innerWidth * 0.5, innerHeight * 0.35], von = zwischen(60, 200), nach = zwischen(60, 260);
      f.runter(x - von, y);
      z.runter(x + von, y);
      for (let i = 1; i <= 25; i++) {
        await bildchen();
        const d = von + ((nach - von) * i) / 25;
        f.zu(x - d, y);
        z.zu(x + d, y);
      }
      f.hoch();
      z.hoch();
    },
    async start() {
      await tippe(document.querySelector('.startknopf'));
      await warte(zwischen(1.5, 9));
      if (session.phase === 'run') await tippe(document.querySelector('.startknopf'));
      await warte(0.4);
    },
    async tipps() {
      await tippe(knopf('Tipp'));
      await warte(0.6);
      await tippe([...document.querySelectorAll('.tipps button')].find((b) => /Tipp zeigen/.test(b.textContent)));
      await warte(zwischen(1, 3));
      await tippe(knopf('Tipp'));
    },
    async tagebuch() {
      await tippe(knopf('Tagebuch'));
      await warte(zwischen(1.5, 4));
      dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
      document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
      await warte(0.5);
      document.querySelector('dialog[open]')?.close();
    },
  };
  const WIE_OFT = { setzen: 34, verschieben: 20, drehen: 14, zuruecklegen: 7, rueckgaengig: 4, drehBlick: 7, zoom: 3, start: 9, tipps: 1.5, tagebuch: 1.5 };
  const wahl = () => {
    let r = zufall() * Object.values(WIE_OFT).reduce((a, b) => a + b, 0);
    return Object.keys(WIE_OFT).find((k) => (r -= WIE_OFT[k]) < 0);
  };
  const liste = (name) => waehrend('Aufstellung', async () => {
    await warte(1.5);
    webkit.messageHandlers.aufstellung.postMessage(name);
    await warte(2.5);
  });
  const oeffne = (n) => waehrend('öffnen', async () => {
    await app.openLevel(n);
    await fertigGebaut();
    await g.engine.ready();
  });

  await liste('Titel');
  const jeLevel = (OPT.minuten * 60) / OPT.level.length;
  for (const n of OPT.level) {
    const zahl = {};
    let meiste = 0, gesetzt = 0;
    wo = `Level ${n}: `;
    await oeffne(n);
    await liste(`Level ${n}, Beginn`);
    for (const ende = performance.now() + jeLevel * 1000; performance.now() < ende;) {
      let was = wahl();
      if (was === 'setzen' && !fach().length) was = zufall() < 0.4 ? 'zuruecklegen' : 'verschieben';
      if (OPT.nur && !OPT.nur.includes(was)) continue;
      zahl[was] = (zahl[was] ?? 0) + 1;
      const vorher = teile().length;
      merke(`${was}, Level ${n}, ${session.phase}, auf dem Tisch: ${JSON.stringify(teile())}`);
      await waehrend(was, TUN[was]);
      if (was === 'setzen' && teile().length > vorher) gesetzt++;
      meiste = Math.max(meiste, teile().length);
      if (['won', 'run'].includes(session.phase) || sichtbar(document.querySelector('.karte'))) { // solved by accident
        await warte(3);
        await oeffne(n);
      }
      await waehrend(`Ruhe nach ${was}`, () => warte(zufall() < 0.15 ? zwischen(2, 5) : zwischen(0.5, 1.2)));
    }
    console.warn(`Level ${n}: ${JSON.stringify(zahl)}, ${gesetzt} davon gesetzt, höchstens ${meiste} Teile auf dem Tisch`);
    await waehrend('Lösung aufbauen', async () => { await g.solve(); await g.engine.ready(); });
    await liste(`Level ${n}, Ende`);
    await waehrend('Lauf', async () => {
      await tippe(document.querySelector('.startknopf'));
      for (const ende = performance.now() + 15000; performance.now() < ende && session.phase === 'run';) await warte(0.1);
      await warte(3);
    });
  }
}
