// The scene „leck“ of tools/ipad/speicher.ts: one and the same thing over and over, faster than in real life, to see what it
// leaves behind in the graphics process. Runs in the page after speicher-szenen.js.
async function leck(g) {
  const liste = async (name) => { await warte(1.5); webkit.messageHandlers.aufstellung.postMessage(name); await warte(1.5); };
  const TUN = {
    /** Nothing but pictures. */
    ruhe: () => warte(1),
    /** Started and stopped: the shelf and the knobs move out of the way and come back. */
    start: async () => { g.start(); await warte(0.8); g.session.reset(); await warte(0.7); },
    /** As many starts, but too short for anything to move. */
    kurz: async () => { g.start(); await warte(0.12); g.session.reset(); await warte(0.12); },
    level: async (i) => { await g.app.openLevel(OPT.level[i % OPT.level.length]); await g.engine.ready(); await warte(0.6); },
  };
  if (OPT.css) document.head.append(Object.assign(document.createElement('style'), { textContent: OPT.css }));
  const zweite = sessionStorage.getItem('speicher.leck'), [n] = OPT.level;
  await waehrend('öffnen', async () => { await g.app.openLevel(n); await g.engine.ready(); await g.solve(); await g.engine.ready(); await warte(8); });
  await liste(zweite ? 'neue Seite' : 'Beginn');
  if (zweite) return;
  setInterval(() => dispatchEvent(new PointerEvent('pointermove')), 1000); // whoever only watches gets half as many pictures
  let mal = 0, bilder = 0;
  const { render } = g.engine;
  g.engine.render = function (dt) { bilder++; render.call(this, dt); };
  for (let m = 1; m <= OPT.minuten * 2; m++) {
    const ende = performance.now() + 30000;
    await waehrend(OPT.nur?.[0] ?? 'start', async () => { while (performance.now() < ende) await TUN[OPT.nur?.[0] ?? 'start'](mal++); });
    await liste(`${mal}-mal`);
  }
  console.warn(`${mal}-mal, ${bilder} Bilder`);
  if (!OPT.neu) return;
  sessionStorage.setItem('speicher.leck', '1');
  const url = new URL(location.href);
  url.searchParams.set('runde', '2');
  location.replace(url);
  return new Promise(() => {});
}
