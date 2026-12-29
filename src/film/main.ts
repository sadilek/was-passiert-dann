import { Session } from '../game/session.ts';
import { Engine } from '../render/engine.ts';
import { QUALITY } from '../render/quality.ts';
import { initPhysics } from '../sim/index.ts';
import { Buehne } from './buehne.ts';
import type { Blick, Einstellung, Guete } from './buehne.ts';
import { EINSTELLUNGEN } from './einstellungen.ts';

/**
 * Page behind tools/film.ts; not part of the game (only index.html is built). Pictures leave it as raw half floats by POST,
 * because a screenshot would have 8 bits and a compression that the film does not need.
 */
const q = new URLSearchParams(location.search);
const [breite, hoehe] = [innerWidth, innerHeight];
Object.assign(QUALITY.ultra, {
  outputPixels: breite * hoehe, internalPixels: breite * hoehe, minDynamic: 1, temporal: false, shadowMap: 4096, lightShadow: 1024, effectLights: 8, dust: 2.2, anisotropy: 16,
  // The noise pattern of these moves on with every rendering: a mean of many needs little from each of them.
  ...(Number(q.get('proben') ?? 1) >= 32
    ? { shadowTaps: 4, contactSteps: 7, skyTaps: 3, aoSamples: 3, ssr: 0.5, godraySteps: 6 }
    : { shadowTaps: 12, contactSteps: 14, skyTaps: 10, aoSamples: 10, ssr: 1, godraySteps: 16 }),
});

if (q.has('spur')) (await import('three/webgpu')).Node.captureStackTrace = true;
await initPhysics();
const session = new Session();
const engine = new Engine();
await engine.init(document.querySelector<HTMLCanvasElement>('#view')!);
engine.dynamic.enabled = false;
const buehne = new Buehne(engine, session, breite, hoehe);

const film = {
  buehne, engine, session, EINSTELLUNGEN,
  bereit: true,
  async lade(name: string): Promise<{ dauer: number }> {
    const e = EINSTELLUNGEN.find((x) => x.name === name);
    if (!e) throw new Error(`Einstellung ${name} gibt es nicht`);
    await buehne.lade(e);
    return { dauer: e.dauer };
  },
  async bild(g: Guete): Promise<void> {
    const px = await buehne.bild(g);
    const r = await fetch('/__film', { method: 'POST', body: px.buffer as ArrayBuffer });
    if (!r.ok) throw new Error(`Bild nicht angenommen: ${r.status}`);
  },
  vor: (n: number) => buehne.vor(n),
  /** Scouting: any machine in any room, looked at from anywhere (tools/film.ts --frei). */
  frei: async (f: { welt: Einstellung['welt']; teile: Einstellung['teile']; lauf?: boolean }): Promise<void> => {
    await buehne.lade({ name: 'frei', dauer: 1e9, welt: f.welt, teile: f.teile, lauf: f.lauf ?? true, kamera: () => film.blick });
  },
  blick: { pos: [0, 1, 2], ziel: [0, 0, 0], fov: 35 } as Blick,
};
(window as unknown as { film: typeof film }).film = film;
