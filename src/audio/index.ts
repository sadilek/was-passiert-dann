/**
 * Sound of the whole game.
 *
 *     const audio = await createAudio(session, engine)
 *
 *     audio.setVolume('musik' | 'effekte' | 'raum' | 'stimme', 0…1)
 *     audio.ui('klick')               interface sounds, names in ui.ts; unknown names are ignored
 *     audio.setWorld('kueche')        room tone and reverb; the music follows the level by itself
 *     await audio.speak('level-03')   something Adele wrote, see below → seconds, 0 if there is nothing to hear
 *     audio.stopSpeaking()
 *     audio.canSpeak('level-03')      is there anything to hear for this id in the current edition?
 *     audio.underSpeech(true|false)   somebody else speaks (the voice of the system): music and room step back as for Adele
 *     audio.dispose()
 *
 * **Editions** (docs/VARIANTEN.md): src/game/variante.ts says which one is to be heard. Whatever is missing in `plus` comes
 * from `pur`, sound by sound.
 *
 * **speak(id)** takes the ids of src/ui/texte.ts: `level-01` … `level-20` (the `story` of the level), `raum-<welt>`,
 * `brief-04` …, `abspann`. In `plus` Adele reads the text, and music and room step back meanwhile. In `pur` her pen
 * writes it: word by word at the moments that src/ui/tale.ts calculates (penPlan in speech.ts uses the same weights), so the
 * writing on screen only has to start when the promise resolves and to last the returned number of seconds. A new text ends
 * the one before. Before the first click or key press browsers allow no sound; speak() returns 0 then.
 *
 * Files are fetched right away, but nothing plays before the first gesture. In the background everything is silent, and it
 * comes back after a lock, a call or another app: by itself if the browser allows it, otherwise with the next touch. If a
 * context is beyond help (WebKit sometimes leaves one behind that claims to run), it is replaced.
 *
 * **Memory**: music plays from segments (reel.ts), only one edition is decoded, effects only for the parts on the table (stock.ts),
 * and the tablet keeps effects at 32 and rooms at 24 kHz. Numbers: docs/TON-NOTIZEN.md, measured by pipeline/audio/speicher.ts.
 */
import type { Session } from '../game/session.ts';
import { tonfassung } from '../game/variante.ts';
import { geraet } from '../game/geraet.ts';
import type { Engine } from '../render/engine.ts';
import { levelId } from '../ui/texte.ts';
import { Bank } from './bank.ts';
import type { VolumeKind } from './mixer.ts';
import { Speech } from './speech.ts';
import { pieceFor, SoundStage, warn } from './stage.ts';
import { Stock } from './stock.ts';
import type { Scene } from './stage.ts';

export type { VolumeKind } from './mixer.ts';
export type { Scene } from './stage.ts';

export interface GameAudio {
  /** 0…1 */
  setVolume(kind: VolumeKind, v: number): void;
  ui(name: string): void;
  /** `titel` and `abspann` only change the music. */
  setWorld(world: Scene): void;
  speak(id: string): Promise<number>;
  stopSpeaking(): void;
  canSpeak(id: string): boolean;
  underSpeech(on: boolean): void;
  dispose(): void;
  /** For tests. */
  readonly stage: SoundStage | null;
}

const GESTURES = ['pointerdown', 'pointerup', 'keydown', 'touchend', 'click'] as const;

export async function createAudio(session: Session, engine: Engine): Promise<GameAudio> {
  const root = `${import.meta.env.BASE_URL}audio/`;
  const speech = new Speech(root, tonfassung());
  const tablet = geraet() === 'tablet';
  const [bank] = await Promise.all([Bank.open(root, tonfassung(), tablet), speech.use(tonfassung())]);
  const volume: Record<VolumeKind, number> = { musik: 0.6, effekte: 0.9, raum: 0.6, stimme: 0.9 };
  let ctx: AudioContext | null = null;
  let stage: SoundStage | null = null;
  let room: Scene | null = null;
  let credits = false;
  let under = false;
  let raf = 0;
  const stop = new AbortController();
  const { signal } = stop;

  // Interface sounds and impacts first, then the piece that will be needed after the first click.
  const stock = new Stock(bank, session, warn);
  if (tonfassung() === 'pur') void bank.load('effekte.pak', bank.names('effekte.pak').filter((n) => n.startsWith('feder_'))).catch(warn);
  const prefetch = () => {
    if (!session.level) return;
    if (!stage) void bank.music(pieceFor(session.level, bank)).catch(warn);
    speech.expect(levelId(session.level.n));
  };
  const offLevel = session.on('level', prefetch);
  prefetch();

  /** Audio time that has not moved since `since` although the context should be running. */
  const watch = { time: -1, since: 0 };
  const stuck = (): boolean => watch.since > 0 && performance.now() - watch.since > 1500;

  const open = () => {
    const c = (ctx = new AudioContext({ latencyHint: tablet ? 'balanced' : 'interactive', sampleRate: bank.rate }));
    const s = (stage = new SoundStage(c, bank, session, () => engine.camera.matrixWorld.elements, speech, tablet));
    for (const k of Object.keys(volume) as VolumeKind[]) s.mixer.setVolume(k, volume[k]);
    if (room) s.scene(room);
    if (credits) s.scene('abspann');
    if (under) s.mixer.speech(true);
    watch.time = -1;
    watch.since = 0;
    // After a call Safari says `interrupted`, later `suspended`; as soon as the page is in front again we want to go on.
    c.addEventListener('statechange', () => c === ctx && !document.hidden && c.state !== 'running' && c.state !== 'closed' && resume());
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (c.currentTime !== watch.time || c.state !== 'running') {
        watch.time = c.currentTime;
        watch.since = 0;
      } else watch.since ||= performance.now();
      try {
        s.frame();
      } catch (e) {
        // Sound must never stop the game.
        cancelAnimationFrame(raf);
        warn(e);
      }
    };
    raf = requestAnimationFrame(loop);
  };
  const close = () => {
    cancelAnimationFrame(raf);
    speech.stop();
    stage?.dispose();
    void ctx?.close().catch(() => undefined);
    stage = null;
    ctx = null;
  };
  const resume = () => void ctx?.resume().catch(() => undefined);

  const touch = () => {
    if (document.hidden) return;
    if (ctx && stuck()) close();
    if (!ctx) open();
    if (ctx!.state !== 'running') resume();
  };
  for (const g of GESTURES) addEventListener(g, touch, { capture: true, passive: true, signal });
  const visible = () => {
    if (document.hidden) void ctx?.suspend().catch(() => undefined);
    else resume();
  };
  document.addEventListener('visibilitychange', visible, { signal });
  // Not every way back into an installed web app comes with a visibilitychange.
  for (const e of ['pageshow', 'focus'] as const) addEventListener(e, visible, { signal });
  addEventListener('pagehide', () => void ctx?.suspend().catch(() => undefined), { signal });

  // The credits are a page of the interface (class `ende`) and not a level; leaving them loads the title.
  const pages = new MutationObserver((list) => {
    for (const m of list) {
      for (const n of m.addedNodes) if (n instanceof HTMLElement && n.matches('dialog.ende')) api.setWorld('abspann');
    }
  });
  pages.observe(document.body, { childList: true });

  const api: GameAudio = {
    get stage() {
      return stage;
    },
    setVolume(kind, v) {
      volume[kind] = v;
      stage?.mixer.setVolume(kind, v);
    },
    ui: (name) => stage?.ui(name),
    setWorld(world) {
      credits = world === 'abspann';
      if (world !== 'titel' && world !== 'abspann') room = world;
      stage?.scene(world);
    },
    speak: (id) => speech.speak(id),
    stopSpeaking: () => speech.stop(),
    canSpeak: (id) => speech.can(id),
    underSpeech(on) {
      under = on;
      stage?.mixer.speech(on);
    },
    dispose() {
      stop.abort();
      offLevel();
      stock.dispose();
      pages.disconnect();
      close();
    },
  };
  return api;
}
