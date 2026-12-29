/**
 * The German voice that the device brings along (speechSynthesis). It reads everything for which there is no recording:
 * in the edition `pur` that is everything (docs/VARIANTEN.md). No text leaves the device: only voices
 * that work locally are used.
 *
 * In automated runs it stays silent, because it ignores --mute-audio. It then only keeps time and notes what it would
 * have said in window.__vorgelesen.
 */
const mute = navigator.webdriver || new URLSearchParams(location.search).has('stumm');
const synth: SpeechSynthesis | null = 'speechSynthesis' in window ? window.speechSynthesis : null;
declare global {
  interface Window { __vorgelesen?: string[] }
}

let best: SpeechSynthesisVoice | null = null;
let tell = (): void => undefined;
/** Called when the list of voices has arrived or changed. */
export const onSystemVoice = (f: () => void): void => void (tell = f);

const GOOD = /premium|enhanced|erweitert|siri/i;
/** Joke voices of Apple that speak German as well. */
const ODD = /eddy|flo|grandma|grandpa|oma|opa|reed|rocko|sandy|shelley/i;
function choose(): void {
  const rank = (v: SpeechSynthesisVoice) => (GOOD.test(`${v.name} ${v.voiceURI}`) ? 4 : 0) + (ODD.test(v.name) ? 0 : 2) + (/^de[-_]DE/i.test(v.lang) ? 1 : 0);
  best = (synth?.getVoices() ?? []).filter((v) => /^de\b|^de[-_]/i.test(v.lang) && v.localService).sort((a, b) => rank(b) - rank(a))[0] ?? null;
  tell();
}
if (synth && !mute) {
  choose();
  synth.addEventListener?.('voiceschanged', choose);
}

let turn = 0;
/** Safari forgets utterances that nobody holds on to, and then never says that they are over. */
let held: SpeechSynthesisUtterance[] = [];

export const systemVoice = {
  get available(): boolean {
    return mute || best !== null;
  },
  stop(): void {
    turn++;
    held = [];
    if (!mute) synth?.cancel();
  },
  /** Reads sentence by sentence and says which one begins. Resolves when it is over or has been stopped. */
  async speak(sentences: string[], volume: number, begins: (i: number) => void): Promise<void> {
    systemVoice.stop();
    const mine = turn;
    if (mute) {
      (window.__vorgelesen ??= []).push(sentences.join(' '));
      for (let i = 0; i < sentences.length && mine === turn; i++) {
        begins(i);
        await new Promise((r) => setTimeout(r, sentences[i]!.length * 65));
      }
      return;
    }
    if (!synth || !best) return;
    await new Promise<void>((resolve) => {
      const watch = setInterval(() => mine !== turn && over(), 100);
      const over = () => {
        clearInterval(watch);
        resolve();
      };
      held = sentences.map((s, i) => {
        const u = new SpeechSynthesisUtterance(s);
        u.voice = best;
        u.lang = best!.lang;
        u.rate = 0.95;
        u.volume = volume;
        u.onstart = () => mine === turn && begins(i);
        if (i === sentences.length - 1) u.onend = over;
        u.onerror = over;
        return u;
      });
      for (const u of held) synth.speak(u);
    });
  },
};
