import { Farben } from './app/farben.ts';
import { eingerichtet, erstesMal, starteApp, startetNicht, wechsleBeimStart, zimmerDa } from './app/index.ts';
import { karteDa, zurueck } from './app/rueckkehr.ts';
import { vollbildBeimTippen } from './app/vollbild.ts';
import { beginneSpur } from './app/vorfall.ts';
import { geraet } from './game/geraet.ts';
import { Save } from './game/save.ts';
import { Loader } from './ui/loader.ts';
import { drawing, loadDrawings } from './ui/pictures.ts';

/**
 * URL switches:
 *   ?dev          scripted control through window.__game, time only moves with advance(), no interface (tools/shot.ts)
 *   ?dev&ui=1     the real game with interface and running clock, plus window.__game (tools/ui-test.ts)
 *   ?ui=0         a running level without interface, e.g. for recordings; &level=3 picks the level
 *   &film=1       with ?dev&ui=1: also show the opening film on the first start
 *   &level=3      skip the title and open this level        &alle=1  every level is unlocked
 *   ?variante=pur another edition, if its files are there (src/game/variante.ts)
 *   ?frisch=0     never replaces the page by a new one after long play (src/app/abnutzung.ts)
 *   ?messlauf     measures this device room by room and shows one page of results (src/app/messlauf.ts)
 */
const query = new URLSearchParams(location.search);
const dev = query.has('dev');
const withUi = query.has('ui') ? query.get('ui') !== '0' : !dev;
const scripted = dev && !withUi;
const wanted = Number(query.get('level')) || 0;
const canvas = document.querySelector<HTMLCanvasElement>('#view')!;

// This is a table with things on it, not a page: no zooming, no magnifier, no menu under the finger.
for (const type of ['gesturestart', 'gesturechange', 'contextmenu', 'dragstart']) {
  document.addEventListener(type, (e) => !(e.target as Element).closest?.('input[type=text]') && e.preventDefault(), { passive: false });
}
// The on-screen keyboard pushes the page up; Safari does not always push it back.
document.addEventListener('focusout', () => scrollTo(0, 0));

if (query.has('messlauf')) {
  await (await import('./app/messlauf.ts')).messlauf();
  await new Promise(() => {}); // the game itself does not start
}

/** A level that the system threw the player out of. */
const thrown = withUi ? zurueck() : null, ort = wanted ? null : thrown;
if (withUi && !dev) beginneSpur();
if (withUi) vollbildBeimTippen();
if (withUi && !dev && ort === null) await wechsleBeimStart();

class NoGpu extends Error {}
const loader = new Loader();
/** Everything is fetched and prepared once, with a page that says so. */
const einrichten = withUi && !dev && ort === null && 'gpu' in navigator && (await erstesMal());
if (einrichten) {
  loader.setUp();
  void starteApp();
}
if (scripted) document.querySelector('#laden')?.setAttribute('hidden', '');
document.documentElement.toggleAttribute('data-ohne-ui', !withUi);
const drawings = withUi ? loadDrawings().then(() => loader.picture(drawing('titel'))) : null;
// All of them now: a slip whose handwriting arrives later changes its height, and the view was chosen around it.
const fonts = withUi ? Promise.allSettled([...document.fonts].map((f) => f.load())) : null;

const haengt = withUi && !dev && !einrichten ? setTimeout(startetNicht, 90_000) : undefined;

try {
  if (!('gpu' in navigator)) throw new NoGpu();
  loader.enter('code');
  const [{ initPhysics }, { Session }, { LEVELS }, { Engine }, { installDevApi }, { App }, { loadAudio }] = await Promise.all([
    import('./sim/index.ts'), import('./game/session.ts'), import('./levels/index.ts'), import('./render/engine.ts'),
    import('./game/devapi.ts'), import('./ui/app.ts'), import('./ui/sound.ts'),
  ]);
  loader.enter('physik');
  await initPhysics();
  const session = new Session();
  const engine = new Engine();
  loader.enter('bild');
  await karteDa();
  await engine.init(canvas);
  loader.watch(() => engine.shaderStand);
  const farben = new Farben(engine);
  if (einrichten) {
    loader.colours(farben);
    void farben.raum('werkstatt', () => true);
  }
  const api = installDevApi(session, engine);

  let app: InstanceType<typeof App> | null = null;
  if (withUi) {
    const save = new Save();
    // At the very first start the files come once, in the right order; whoever asks for them earlier gets them twice.
    const workshop = einrichten ? zimmerDa('werkstatt') : Promise.resolve();
    void workshop.then(() => loadAudio(session, engine)).then(() => app?.applySettings());
    app = new App(session, engine, save, LEVELS, canvas, query.has('alle'));
    api.app = app;
    await Promise.all([drawings, fonts, einrichten && Promise.all([workshop, farben.raum('werkstatt', () => true)])]);
    loader.enter('raum');
    await (wanted || ort ? app.openLevel(wanted || ort!) : ort === 0 ? app.openSandbox() : app.openTitle());
    loader.enter('teile');
  } else if (!dev) {
    const level = LEVELS.find((l) => l.n === wanted) ?? LEVELS[0]!;
    loader.enter('raum');
    await engine.setWorld(level.world);
    session.load(level);
    loader.enter('teile');
    await engine.sync(session);
    engine.setCamera(level.camera ?? { target: [0, 0.1, 0], azimuth: 20, polar: 62, distance: 2.4 });
  }

  const open = async () => {
    clearTimeout(haengt);
    const film = app?.firstTime && !wanted && ort === null && !location.hash && (!dev || query.has('film'));
    const bunt = withUi && !dev ? farben.alle(() => loader.waiting) : Promise.resolve();
    // On a tablet the film and the shaders do not fit into the memory together. There the film is on the device by now
    // and starts quickly enough without being opened beforehand.
    if (film) void (geraet() === 'tablet' ? bunt : Promise.resolve()).then(() => loader.waiting && app!.warmFilm());
    if (film || einrichten) await loader.gate('Eintreten');
    if (einrichten) eingerichtet();
    if (film) void app!.playFilm(true);
    loader.finish();
    if (app) void app.openLink();
    void starteApp();
  };
  let last = performance.now();
  let frames = 0;
  // While the player thinks, nothing moves but dust and flames. Half as many pictures do for that, and the tablet stays cooler:
  // iPadOS slows down a hot one, and then the run stutters (docs/IPAD.md).
  const spares = geraet() === 'tablet' && withUi, THINKS = 3000;
  let touched = last, skipped = false;
  for (const e of ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'keydown'] as const) {
    addEventListener(e, () => { touched = performance.now(); }, { capture: true, passive: true });
  }
  engine.renderer.setAnimationLoop(() => {
    const now = performance.now();
    skipped = spares && !skipped && now - touched > THINKS && app?.mode !== 'titel' && session.phase === 'build' && !engine.stirring;
    if (skipped) return;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    // Nothing to see behind the opened film or the finished loading page: leave the graphics card to the film.
    if (loader.waiting || app?.covered) return;
    if (app?.halted && !engine.recovering) return;
    if (!scripted && !engine.recovering) session.update(dt);
    app?.hand();
    engine.render(dt);
    app?.frame(dt);
    // The first frames still compile shaders; keep the curtain closed until they are through.
    if (++frames === 3) void open();
  });
  api.ready = true;
} catch (e) {
  console.error(e);
  if (e instanceof NoGpu) {
    loader.fail('Dieser Browser zeichnet nicht schnell genug.', 'Das Spiel braucht WebGPU. Nimm ein aktuelles Chrome, Edge oder Safari.');
  } else if (!(window as { nochmal?: () => boolean }).nochmal?.()) {
    loader.fail('Da klemmt etwas.', 'Lade die Seite neu. Hilft das nicht, ist ein aktueller Browser einen Versuch wert.');
    if (withUi && !dev) startetNicht();
  }
}
