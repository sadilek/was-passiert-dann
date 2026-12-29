import type { V3 } from '../sim/index.ts';
import type { Bank } from './bank.ts';

export type VolumeKind = 'musik' | 'effekte' | 'raum' | 'stimme';

type Bus = 'welt' | 'ui' | 'raum' | 'stimme';

export interface PlayOpts {
  /** Loudness in LUFS (loudest 200 ms) as heard from the usual camera distance. */
  level: number;
  /** World position; without it the sound sits in the middle. */
  pos?: V3;
  /** Audio time; default now. */
  at?: number;
  rate?: number;
  variant?: number;
  /** Cutoff in Hz. */
  lowpass?: number;
  /** Seconds after which the sound fades out quickly. */
  tail?: number;
  /** Extra reverb in dB. */
  wet?: number;
  /** World sounds slow down with the simulation, the others do not. */
  bus?: Bus;
  /** -1 … 1, only without `pos`. */
  pan?: number;
  /** Read every frame: the sound follows this point. */
  follow?: () => V3 | null;
}

/** A continuous sound. Sent anew every frame; what is missing fades out. */
export interface Drone {
  key: string;
  sound: string;
  level: number;
  rate?: number;
  lowpass?: number;
  pos: V3;
}

interface Voice {
  src: AudioBufferSourceNode;
  gain: GainNode;
  panner: PannerNode | null;
  level: number;
  rate: number;
  start: number;
  bus: Bus;
  follow: (() => V3 | null) | undefined;
}
interface Loop {
  src: AudioBufferSourceNode;
  gain: GainNode;
  filter: BiquadFilterNode;
  panner: PannerNode;
  lufs: number;
  rate: number;
  quietSince: number;
}

export const db = (x: number): number => 10 ** (x / 20);

/** Never more simultaneous one-shots than this; the quietest gives way. */
const VOICES = { rechner: 32, tablet: 20 };
/** Seconds of reverb on the tablet. */
const SHORT_HALL = 1.1;
/** Below this nothing is worth a voice. */
const FLOOR = -50;
/** What the distance model takes away at the usual camera distance of 2.4 m. */
const DISTANCE_MAKEUP = 6;
const BASE: Record<VolumeKind, number> = { musik: 4, effekte: 1.5, raum: 5, stimme: 1.5 };
const SEND = { welt: -11, raum: -9 };

/** How far music and room step back while somebody speaks, in dB. */
const UNDER_SPEECH = { musik: -9, raum: -5 };

/** Owns the audio graph: four volume groups, positioned voices, room reverb and a safety limiter. */
export class Mixer {
  /** Everything of a group goes in here. */
  readonly musik: GainNode;
  private effekte: GainNode;
  readonly raum: GainNode;
  readonly stimme: GainNode;
  private under: Record<'musik' | 'raum', GainNode>;
  private volume: Partial<Record<VolumeKind, number>> = {};
  private voices = new Set<Voice>();
  private loops = new Map<string, Loop>();
  private rooms: Record<'welt' | 'raum', { send: GainNode; conv: ConvolverNode }>;
  private duckGain: GainNode;
  /** Playback rate of world sounds: below 1 in slow motion. */
  private slow = 1;
  private nodes: AudioNode[] = [];

  /** `tablet`: fewer voices, shorter reverb, and nothing below what its speakers can do. */
  constructor(readonly ctx: BaseAudioContext, private bank: Bank, out: AudioNode = ctx.destination, private tablet = false) {
    const gain = (v = 1) => {
      const g = ctx.createGain();
      g.gain.value = v;
      this.nodes.push(g);
      return g;
    };
    // The compressor only works on loud moments; the browser adds make-up gain of its own, which is taken back here.
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -9;
    comp.knee.value = 6;
    comp.ratio.value = 12;
    comp.attack.value = 0.002;
    comp.release.value = 0.18;
    const clip = ctx.createWaveShaper();
    clip.curve = softClip();
    const sum = gain();
    let head: AudioNode = sum;
    if (tablet) {
      // Its speakers have nothing down there; it would only push the compressor.
      const low = ctx.createBiquadFilter();
      low.type = 'highpass';
      low.frequency.value = 85;
      low.Q.value = 0.6;
      head = sum.connect(low);
      this.nodes.push(low);
    }
    head.connect(comp).connect(gain(db(-3.6))).connect(clip).connect(out);
    this.nodes.push(comp, clip);
    this.musik = gain(0);
    this.duckGain = gain();
    this.under = { musik: gain(), raum: gain() };
    this.musik.connect(this.duckGain).connect(this.under.musik).connect(sum);
    this.effekte = gain(0);
    this.effekte.connect(sum);
    this.raum = gain(0);
    this.raum.connect(this.under.raum).connect(sum);
    this.stimme = gain(0);
    this.stimme.connect(sum);
    const room = (into: GainNode, level: number) => {
      const send = gain(db(level));
      const conv = ctx.createConvolver();
      // The guests of a room bring their own distance along (ambience.py), so one reverb is enough on the tablet.
      if (!tablet || into === this.effekte) send.connect(conv).connect(into);
      this.nodes.push(conv);
      return { send, conv };
    };
    this.rooms = { welt: room(this.effekte, SEND.welt), raum: room(this.raum, SEND.raum) };
  }

  setVolume(kind: VolumeKind, v: number): void {
    const x = (this.volume[kind] = Math.min(1, Math.max(0, v)));
    this[kind].gain.setTargetAtTime(x ** 1.7 * db(BASE[kind] + this.bank.bus(kind)), this.ctx.currentTime, 0.03);
  }

  /** The other edition may be mixed differently. */
  rebalance(): void {
    for (const [k, v] of Object.entries(this.volume)) this.setVolume(k as VolumeKind, v);
  }
  /** The bank provides other sounds now: reverb and running machine noises start over. */
  refresh(): void {
    this.roomSet = false;
    const now = this.ctx.currentTime;
    for (const l of this.loops.values()) {
      l.gain.gain.setTargetAtTime(0, now, 0.08);
      l.src.stop(now + 0.6);
    }
    this.loops.clear();
  }

  /** Music and room step back while somebody speaks. */
  speech(on: boolean): void {
    for (const k of ['musik', 'raum'] as const) this.under[k].gain.setTargetAtTime(on ? db(UNDER_SPEECH[k]) : 1, this.ctx.currentTime, on ? 0.12 : 0.6);
  }

  /** Takes effect as soon as the reverb of that room is decoded. */
  setRoom(world: string): void {
    if (world !== this.room) this.roomSet = false;
    this.room = world;
  }
  private room = '';
  private roomSet = false;

  /** Column-major world matrix of the camera. */
  listen(m: ArrayLike<number>): void {
    const l = this.ctx.listener;
    if (!l.positionX) {
      l.setPosition(m[12]!, m[13]!, m[14]!);
      l.setOrientation(-m[8]!, -m[9]!, -m[10]!, m[4]!, m[5]!, m[6]!);
      return;
    }
    l.positionX.value = m[12]!;
    l.positionY.value = m[13]!;
    l.positionZ.value = m[14]!;
    l.forwardX.value = -m[8]!;
    l.forwardY.value = -m[9]!;
    l.forwardZ.value = -m[10]!;
    l.upX.value = m[4]!;
    l.upY.value = m[5]!;
    l.upZ.value = m[6]!;
  }

  play(name: string, o: PlayOpts): void {
    if (o.level < FLOOR) return;
    const s = this.bank.get(name, o.variant);
    if (!s) return;
    if (this.voices.size >= VOICES[this.tablet ? 'tablet' : 'rechner'] && !this.steal(o.level)) return;
    const { ctx } = this;
    const bus = o.bus ?? 'welt';
    const world = bus === 'welt';
    const at = Math.max(ctx.currentTime, o.at ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = s.buffer;
    const rate = o.rate ?? 1;
    src.playbackRate.value = rate * (world ? this.slow : 1);
    const gain = ctx.createGain();
    gain.gain.value = db(o.level - s.lufs + (o.pos ? DISTANCE_MAKEUP : 0));
    let head: AudioNode = src;
    if (o.lowpass && o.lowpass < 18000) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.Q.value = 0.5;
      f.frequency.value = o.lowpass;
      head = head.connect(f);
    }
    head.connect(gain);
    let panner: PannerNode | null = null;
    const into = bus === 'raum' || bus === 'stimme' ? this[bus] : this.effekte;
    if (o.pos) {
      panner = this.panner(o.pos);
      gain.connect(panner).connect(into);
    } else if (o.pan) {
      const p = ctx.createStereoPanner();
      p.pan.value = o.pan;
      gain.connect(p).connect(into);
    } else gain.connect(into);
    if (bus === 'welt' || bus === 'raum') {
      // The room answers equally loud wherever the camera is, so its share is taken before the distance model.
      const send = ctx.createGain();
      send.gain.value = db((o.wet ?? 0) - (o.pos ? DISTANCE_MAKEUP : 0));
      gain.connect(send).connect(this.rooms[bus].send);
    }
    if (o.tail && o.tail < s.buffer.duration) gain.gain.setTargetAtTime(0, at + o.tail, 0.025);
    const v: Voice = { src, gain, panner, level: o.level, rate, start: at, bus, follow: o.follow };
    this.voices.add(v);
    src.onended = () => {
      this.voices.delete(v);
      gain.disconnect();
    };
    src.start(at);
    if (o.tail && o.tail < s.buffer.duration) src.stop(at + o.tail + 0.2);
  }

  /** Makes room for a sound of this loudness. */
  private steal(level: number): boolean {
    let worst: Voice | null = null;
    let min = level;
    for (const v of this.voices) {
      // A sound that has been ringing for a while matters less.
      const now = v.level - 12 * Math.max(0, this.ctx.currentTime - v.start);
      if (now < min) {
        min = now;
        worst = v;
      }
    }
    if (!worst) return false;
    this.voices.delete(worst);
    this.hush(worst, 0.01);
    return true;
  }

  private hush(v: Voice, tc: number): void {
    v.gain.gain.cancelScheduledValues(0);
    v.gain.gain.setTargetAtTime(0, this.ctx.currentTime, tc);
    v.src.stop(this.ctx.currentTime + tc * 8);
  }

  /** Ends everything that belongs to the machine: the run was reset or another level opened. */
  clearWorld(): void {
    this.silence('welt', 0.06);
    this.drones([]);
  }
  silence(bus: Bus, tc: number): void {
    for (const v of this.voices) if (v.bus === bus) this.hush(v, tc);
  }

  /** Takes the complete list of continuous sounds of this frame. */
  drones(list: Drone[]): void {
    const { ctx } = this;
    const now = ctx.currentTime;
    const seen = new Set<string>();
    for (const d of list) {
      if (d.level < FLOOR) continue;
      const id = `${d.key}/${d.sound}`;
      seen.add(id);
      let l = this.loops.get(id);
      if (!l) {
        const s = this.bank.get(d.sound);
        if (!s?.loop) continue;
        const src = ctx.createBufferSource();
        src.buffer = s.buffer;
        src.loop = true;
        [src.loopStart, src.loopEnd] = s.loop;
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.Q.value = 0.5;
        filter.frequency.value = d.lowpass ?? 20000;
        const gain = ctx.createGain();
        gain.gain.value = 0;
        const panner = this.panner(d.pos);
        const send = ctx.createGain();
        send.gain.value = db(-DISTANCE_MAKEUP);
        src.connect(filter).connect(gain).connect(panner).connect(this.effekte);
        gain.connect(send).connect(this.rooms.welt.send);
        src.playbackRate.value = (d.rate ?? 1) * this.slow;
        // Two equal machines must not run in phase.
        src.start(now, s.loop[0] + Math.random() * (s.loop[1] - s.loop[0]));
        l = { src, filter, gain, panner, lufs: s.lufs, rate: 1, quietSince: Infinity };
        this.loops.set(id, l);
      }
      l.quietSince = Infinity;
      l.rate = d.rate ?? 1;
      l.gain.gain.setTargetAtTime(db(d.level - l.lufs + DISTANCE_MAKEUP), now, 0.03);
      l.src.playbackRate.setTargetAtTime(l.rate * this.slow, now, 0.03);
      l.filter.frequency.setTargetAtTime(d.lowpass ?? 20000, now, 0.03);
      place(l.panner, d.pos);
    }
    for (const [id, l] of this.loops) {
      if (seen.has(id)) continue;
      if (l.quietSince === Infinity) {
        l.quietSince = now;
        l.gain.gain.setTargetAtTime(0, now, 0.04);
      } else if (now - l.quietSince > 0.5) {
        l.src.stop();
        l.gain.disconnect();
        this.loops.delete(id);
      }
    }
  }

  /** Once per frame: moving one-shots (the rocket) and a pending change of the reverb. */
  frame(): void {
    const name = `hall_${this.room}`;
    const hall = this.roomSet || !this.bank.has(name) ? undefined : this.bank.get(name);
    if (hall) {
      const buffer = this.tablet ? shorten(this.ctx, hall.buffer, SHORT_HALL) : hall.buffer;
      for (const r of Object.values(this.rooms)) r.conv.buffer = buffer;
      this.roomSet = true;
      // The convolvers have it now.
      this.bank.forget([name]);
    }
    for (const v of this.voices) {
      const p = v.follow?.();
      if (p && v.panner) place(v.panner, p);
    }
  }

  setSlow(f: number): void {
    if (f === this.slow) return;
    this.slow = f;
    const now = this.ctx.currentTime;
    for (const v of this.voices) if (v.bus === 'welt') v.src.playbackRate.setTargetAtTime(v.rate * f, now, 0.05);
  }

  /** Music steps back for a moment. */
  duck(level: number, hold: number, at = this.ctx.currentTime): void {
    const g = this.duckGain.gain;
    const t = Math.max(at, this.ctx.currentTime);
    g.cancelScheduledValues(t);
    g.setTargetAtTime(db(level), t, 0.02);
    g.setTargetAtTime(1, t + hold, 0.5);
  }

  private panner(p: V3): PannerNode {
    const n = this.ctx.createPanner();
    n.panningModel = 'equalpower';
    n.distanceModel = 'inverse';
    n.refDistance = 1;
    n.rolloffFactor = 0.7;
    place(n, p);
    return n;
  }

  dispose(): void {
    for (const v of this.voices) v.src.stop();
    for (const l of this.loops.values()) l.src.stop();
    this.voices.clear();
    this.loops.clear();
    for (const n of this.nodes) n.disconnect();
  }
}

/** Reverb that dies away earlier: costs less, sounds only a little drier. A ConvolverNode wants the rate of its context. */
function shorten(ctx: BaseAudioContext, b: AudioBuffer, seconds: number): AudioBuffer {
  const step = b.sampleRate / ctx.sampleRate;
  const n = Math.min(Math.floor((b.length - 1) / step), Math.round(seconds * ctx.sampleRate));
  const out = ctx.createBuffer(b.numberOfChannels, n, ctx.sampleRate);
  for (let c = 0; c < b.numberOfChannels; c++) {
    const from = b.getChannelData(c);
    const to = out.getChannelData(c);
    for (let i = 0; i < n; i++) {
      const x = i * step;
      const k = Math.floor(x);
      to[i] = (from[k]! + (from[k + 1]! - from[k]!) * (x - k)) * Math.min(1, ((n - i) / n) * 3);
    }
  }
  return out;
}

function place(n: PannerNode, p: V3): void {
  n.positionX.value = p.x;
  n.positionY.value = p.y;
  n.positionZ.value = p.z;
}

/** Straight up to -3 dBFS, then bends so that it never exceeds -0.5 dBFS. */
function softClip(): Float32Array<ArrayBuffer> {
  const n = 4097;
  const knee = db(-3);
  const top = db(-0.5);
  return Float32Array.from({ length: n }, (_, i) => {
    const x = (i / (n - 1)) * 2 - 1;
    const a = Math.abs(x);
    return Math.sign(x) * (a <= knee ? a : knee + (top - knee) * Math.tanh((a - knee) / (top - knee)));
  });
}
