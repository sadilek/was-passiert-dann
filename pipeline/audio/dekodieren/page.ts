/**
 * Can this browser play our sound files? Open /pipeline/audio/dekodieren/ on the development server in the browser in
 * question (Safari in the iPad simulator); the result is on the page, and the title begins with OK or FEHLER.
 *
 * Decodes every sound, every segment of the music and every recording with the game's own code. Seams are measured at the points
 * where the game cuts: difference of the two copies relative to the signal in dB. The encoder alone gives about -15 to -30;
 * around 0 the decoder would shift the sound by more than the margins allow.
 */
import { Bank } from '../../../src/audio/bank.ts';
import type { Edition, KlangMeta } from '../../../src/audio/bank.ts';

const out = document.getElementById('aus')!;
const say = (s: string) => (out.textContent += `${s}\n`);
const errors: string[] = [];
const db = (x: number) => 20 * Math.log10(x + 1e-9);

/** Difference between two places of one or two buffers, relative to their level. */
function gap(a: AudioBuffer, at: number, b: AudioBuffer, bt: number, seconds = 0.02): number {
  const n = Math.round(seconds * a.sampleRate);
  const [x, y] = [a.getChannelData(0), b.getChannelData(0)];
  const [i, j] = [Math.round((at - seconds / 2) * a.sampleRate), Math.round((bt - seconds / 2) * b.sampleRate)];
  let d = 0;
  let s = 0;
  for (let k = 0; k < n; k++) {
    d += (x[i + k]! - y[j + k]!) ** 2;
    s += (x[i + k]! ** 2 + y[j + k]! ** 2) / 2;
  }
  return db(Math.sqrt(d / (s + 1e-9 * n)));
}
const middle = (l: number[]) => [...l].sort((a, b) => a - b)[Math.floor(l.length / 2)] ?? NaN;

async function edition(e: Edition, saving: boolean) {
  const r = await fetch(`/audio/${e}/klang.json`);
  if (!r.ok || r.headers.get('content-type')?.includes('html')) return say(`${e}: nicht vorhanden`);
  const meta = (await r.json()) as KlangMeta;
  const bank = await Bank.open('/audio/', e, saving);
  let t = performance.now();
  let bytes = 0;
  let count = 0;
  const seams: number[] = [];
  for (const [name, s] of Object.entries(meta.sounds)) {
    try {
      await bank.load(s.f, [name]);
    } catch (x) {
      errors.push(`${e}/${name}: ${x}`);
      continue;
    }
    s.v.forEach(([, , seconds], i) => {
      const { buffer, loop } = bank.get(name, i)!;
      count++;
      bytes += buffer.length * buffer.numberOfChannels * 4;
      if (buffer.duration < seconds - 0.02) errors.push(`${e}/${name}-${i}: ${buffer.duration.toFixed(3)} s statt ${seconds} s`);
      if (loop) seams.push(gap(buffer, loop[0], buffer, loop[1]));
    });
  }
  say(`${e}: ${count} Klänge in ${Math.round(performance.now() - t)} ms, dekodiert ${(bytes / 1e6).toFixed(1)} MB ${saving ? 'in der Sparfassung fürs Tablet' : 'bei 48 kHz'} (alle Räume zusammen); Schleifen: Mitte ${middle(seams).toFixed(1)} dB, schlechteste ${Math.max(...seams).toFixed(1)} dB`);
  t = performance.now();
  let slowest = 0;
  let segments = 0;
  const cuts: number[] = [];
  for (const [name, m] of Object.entries(meta.music)) {
    if (!m.cuts) {
      say(`${e}/${name}: altes Format`);
      continue;
    }
    try {
      const p = await bank.music(name);
      const all: Map<string, AudioBuffer>[] = [];
      for (let i = 0; i < m.cuts.length - 1; i++) {
        const t0 = performance.now();
        all.push(await p.decode(i));
        slowest = Math.max(slowest, performance.now() - t0);
        segments += all[i]!.size;
        const want = (m.cuts[i + 1]! - m.cuts[i]!) / 48000 + m.margin;
        for (const [k, b] of all[i]!) if (b.duration < want) errors.push(`${e}/${name}-${k} Abschnitt ${i}: ${b.duration.toFixed(3)} s statt ${want.toFixed(3)} s`);
      }
      if (m.loop) {
        all.forEach((a, i) => {
          const next = all[(i + 1) % all.length]!;
          for (const [k, b] of a) cuts.push(gap(b, m.margin + (m.cuts[i + 1]! - m.cuts[i]!) / 48000, next.get(k)!, m.margin));
        });
      }
    } catch (x) {
      errors.push(`${e}/${name}: ${x}`);
    }
  }
  say(`${e}: ${segments} Musikabschnitte in ${Math.round(performance.now() - t)} ms, langsamster ${Math.round(slowest)} ms; Nähte: Mitte ${middle(cuts).toFixed(1)} dB, schlechteste ${Math.max(...cuts).toFixed(1)} dB`);
  if (middle(seams) > -8 || middle(cuts) > -8) errors.push(`${e}: Nähte passen nicht, der Decoder verschiebt`);
}

async function voices() {
  const r = await fetch('/audio/plus/stimme/index.json');
  if (!r.ok || r.headers.get('content-type')?.includes('html')) return say('Stimme: nicht vorhanden');
  const list = (await r.json()) as Record<string, { s: number }>;
  const c = new OfflineAudioContext(1, 1, 48000);
  for (const [id, { s }] of Object.entries(list)) {
    try {
      const b = await c.decodeAudioData(await (await fetch(`/audio/plus/stimme/${id}.webm`)).arrayBuffer());
      if (Math.abs(b.duration - s) > 0.1) errors.push(`Stimme ${id}: ${b.duration.toFixed(2)} s statt ${s} s`);
    } catch (x) {
      errors.push(`Stimme ${id}: ${x}`);
    }
  }
  say(`Stimme: ${Object.keys(list).length} Aufnahmen`);
}

say(navigator.userAgent);
try {
  const live = new AudioContext({ sampleRate: 48000 });
  say(`AudioContext: ${live.sampleRate} Hz, Zustand ${live.state}, cancelAndHoldAtTime ${'cancelAndHoldAtTime' in AudioParam.prototype}`);
  void live.close();
  await edition('pur', false);
  await edition('pur', true);
  await edition('plus', true);
  await voices();
} catch (e) {
  errors.push(String(e));
}
say(errors.length ? `\nFEHLER (${errors.length}):\n${errors.slice(0, 40).join('\n')}` : '\nOK');
document.title = errors.length ? `FEHLER ${errors.length}` : 'OK';
document.body.dataset['fertig'] = '1';
