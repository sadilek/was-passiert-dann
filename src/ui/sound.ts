import type { Engine } from '../render/engine.ts';
import type { Session } from '../game/session.ts';
import type { WorldId } from '../sim/index.ts';
import type { VolumeKind } from '../game/save.ts';

/** Names passed to audio.ui(). The audio module may ignore those it does not know. */
export type UiSound =
  | 'klick' | 'nehmen' | 'setzen' | 'raster' | 'drehen' | 'ungueltig' | 'loeschen' | 'rueckgaengig'
  | 'blaettern' | 'auf' | 'zu' | 'start' | 'zurueck' | 'stern' | 'geschafft' | 'tipp';

export interface AudioApi {
  setVolume(kind: VolumeKind, v: number): void;
  ui(name: UiSound): void;
  setWorld(world: WorldId): void;
  /**
   * Voice (`plus`) or pen (`pur`) for a text of texte.ts or the note of a level. Returns the length in seconds as soon as
   * it starts, 0 if there is nothing to hear.
   */
  speak?(id: string): number | Promise<number>;
  stopSpeaking?(): void;
  /** Music and room step back while the voice of the device reads. */
  underSpeech?(on: boolean): void;
  /** Whether there is a recording in the current edition; without this method the interface assumes there is one. */
  canSpeak?(id: string): boolean;
}

let api: AudioApi | null = null;
let ready = (): void => undefined;
/** Called when the audio module has arrived. */
export const onAudio = (f: () => void): void => void (ready = f);

/** Loads src/audio/index.ts if it exists. Without it, or if it fails, the game is simply silent. */
export async function loadAudio(session: Session, engine: Engine): Promise<void> {
  const load = Object.values(import.meta.glob('../audio/index.ts'))[0];
  if (!load) return;
  try {
    const m = (await load()) as { createAudio?: (s: Session, e: Engine) => AudioApi | Promise<AudioApi> };
    api = (await m.createAudio?.(session, engine)) ?? null;
    ready();
  } catch (e) {
    console.warn('Ton nicht verfügbar:', e);
  }
}

const safely = (fn: (a: AudioApi) => void): void => {
  if (!api) return;
  try {
    fn(api);
  } catch (e) {
    console.warn('Ton:', e);
  }
};
export const sound = {
  get available(): boolean {
    return api !== null;
  },
  ui: (name: UiSound) => safely((a) => a.ui(name)),
  volume: (kind: VolumeKind, v: number) => safely((a) => (kind !== 'stimme' || a.speak) && a.setVolume(kind, v)),
  world: (w: WorldId) => safely((a) => a.setWorld(w)),
  hush: (on: boolean) => safely((a) => a.underSpeech?.(on)),
};

/** The sound that goes with something Adele wrote: her voice in `plus`, the scratching of the pen in `pur`. */
export const voice = {
  get available(): boolean {
    return Boolean(api?.speak);
  },
  has: (id: string): boolean => Boolean(api?.speak) && (api!.canSpeak?.(id) ?? true),
  /** Starts it and tells how many seconds it takes; 0 if nothing will be heard. */
  async speak(id: string): Promise<number> {
    if (!voice.has(id)) return 0;
    try {
      const s = await api!.speak!(id);
      return typeof s === 'number' && Number.isFinite(s) ? Math.max(0, s) : 0;
    } catch (e) {
      console.warn('Stimme:', e);
      return 0;
    }
  },
  stop: () => safely((a) => a.stopSpeaking?.()),
};
