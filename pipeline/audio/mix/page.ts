/** Page behind mix.ts: runs a machine and the game's own sound code in an OfflineAudioContext, faster than real time. */
import { Session } from '../../../src/game/session.ts';
import { LEVELS } from '../../../src/levels/index.ts';
import { initPhysics, withIds } from '../../../src/sim/index.ts';
import type { LevelDef, Placement } from '../../../src/sim/index.ts';
import { TITLE_MACHINE } from '../../../src/ui/titlemachine.ts';
import { Bank } from '../../../src/audio/bank.ts';
import type { Edition, Piece } from '../../../src/audio/bank.ts';
import type { PlayOpts, VolumeKind } from '../../../src/audio/mixer.ts';
import { Speech } from '../../../src/audio/speech.ts';
import { pieceFor, SoundStage } from '../../../src/audio/stage.ts';
import type { Scene } from '../../../src/audio/stage.ts';
import { Stock } from '../../../src/audio/stock.ts';

export interface Job {
  /** Level number, 'titel', or a list of parts. */
  what: number | 'titel' | Placement[];
  world?: LevelDef['world'];
  /** Stage of the second notebook: its piece instead of that of the room (only in `plus`). */
  etappe?: number;
  goal?: LevelDef['goal'];
  timeout?: number;
  /** Seconds before the start, and in total. */
  build: number;
  seconds: number;
  volume: Record<VolumeKind, number>;
  /** Simulation speed from a moment on: [[seconds, speed], …] */
  speed: [number, number][];
  /** [seconds, name] */
  ui: [number, string][];
  /** Second at which the player goes back to the build phase. */
  reset?: number;
  scene?: Scene;
  /** Edition of the game, default `pur`. */
  fassung?: Edition;
  /** Sound path of the iPad: effects at 32 kHz, shorter reverb, fewer voices. */
  tablet?: boolean;
  /** Changes of edition while everything plays: [[seconds, edition], …] */
  umschalten?: [number, Edition][];
  /** Something Adele wrote: [[seconds, id], …] */
  sprich?: [number, string][];
}

const FPS = 60;
const banks = new Map<boolean, Promise<Bank>>();
const bankFor = (tablet: boolean) => {
  if (!banks.has(tablet)) banks.set(tablet, Bank.open('/audio/', 'pur', tablet));
  return banks.get(tablet)!;
};

async function mix(job: Job) {
  await initPhysics();
  const bank = await bankFor(job.tablet ?? false);
  const speech = new Speech('/audio/', 'pur');
  const session = new Session();
  const base: LevelDef = {
    n: job.etappe ? job.etappe * 10 + 20 : 1, world: job.world ?? 'werkstatt', title: '', goalText: '', story: '', goal: job.goal ?? [], fixed: [], inventory: [], solution: [],
    hints: ['', '', ''], parParts: 1, timeout: job.timeout ?? 60,
  };
  const level = job.what === 'titel' ? TITLE_MACHINE : typeof job.what === 'number' ? LEVELS.find((l) => l.n === job.what)! : { ...base, fixed: job.what };
  const world = job.world ?? level.world;
  const piece = job.scene ?? (job.what === 'titel' ? 'titel' : world);
  // Depends on the edition: only `plus` has pieces for the stages.
  const names = () => [...new Set([piece, pieceFor({ ...level, world }, bank)].flatMap((p) => [p, `erfolg-${p}`, `fehlschlag-${p}`]))].filter((n) => bank.piece(n));
  // The game drops pieces it no longer needs; here rendering is faster than decoding them again.
  const load = Object.getPrototypeOf(bank).music as Bank['music'];
  const pieces = new Map<string, Promise<Piece>>();
  bank.music = (n) => {
    const id = `${bank.piece(n)?.from}/${n}`;
    if (!pieces.has(id)) {
      pieces.set(id, load.call(bank, n, names()).then(async (p) => {
        const all = await Promise.all(p.meta.cuts.slice(1).map((_, i) => p.decode(i)));
        return { ...p, decode: (i: number) => Promise.resolve(all[i]!) };
      }));
    }
    return pieces.get(id)!;
  };
  const first = job.fassung ?? 'pur';
  // Everything is decoded beforehand, the wanted edition last.
  for (const e of new Set([...(job.umschalten ?? []).map(([, e]) => e), first].reverse())) {
    await bank.use(e);
    await Promise.all([bank.load('raum.pak'), speech.use(e), ...names().map((n) => bank.music(n))]);
  }
  await bank.use(first);
  await speech.use(first);
  if (first === 'plus' && bank.piece(piece)?.from !== 'plus') console.warn(`${piece}: keine Musik in plus, es spielt pur`);

  const ctx = new OfflineAudioContext(2, Math.round(job.seconds * 48000), 48000);
  // Usual camera: 2.4 m from the middle of the table, 62° from the zenith, 20° to the side.
  const camera = cameraMatrix(level.camera?.distance ?? 2.4, level.camera?.polar ?? 62, level.camera?.azimuth ?? 20);
  session.load({ ...level, world });
  if (typeof job.what === 'number') for (const { id: _id, ...p } of withIds(level.solution)) session.add(p);
  // Effects as in the game: only those that this table can need.
  const stock = new Stock(bank, session, console.error);
  const always = [`hall_${world}`, ...(job.sprich ? bank.names('effekte.pak').filter((n) => n.startsWith('feder_')) : [])];
  await Promise.all([stock.ready, bank.load('effekte.pak', always)]);
  const stage = new SoundStage(ctx, bank, session, () => camera, speech, job.tablet);
  for (const k of Object.keys(job.volume) as VolumeKind[]) stage.mixer.setVolume(k, job.volume[k]);
  stage.scene(world);
  if (job.scene) stage.scene(job.scene);

  const log: string[] = [];
  const names_ = new Map<string, number>();
  const play = stage.mixer.play.bind(stage.mixer);
  stage.mixer.play = (name: string, o: PlayOpts) => {
    names_.set(name, (names_.get(name) ?? 0) + 1);
    if (o.bus === undefined || o.bus === 'welt') log.push(`${(o.at ?? ctx.currentTime).toFixed(3)} ${name} ${o.level.toFixed(1)}`);
    if (!bank.has(name)) log.push(`FEHLT ${name}`);
    else if (o.level > -50 && !bank.get(name)) log.push(`FEHLT im Speicher: ${name}`);
    play(name, o);
  };
  const drones = stage.mixer.drones.bind(stage.mixer);
  stage.mixer.drones = (l) => {
    for (const d of l) {
      names_.set(`~${d.sound}`, Math.max(names_.get(`~${d.sound}`) ?? -99, Math.round(d.level * 10) / 10));
      if (!bank.has(d.sound)) log.push(`FEHLT ${d.sound}`);
      else if (!bank.get(d.sound)) log.push(`FEHLT im Speicher: ${d.sound}`);
    }
    drones(l);
  };
  session.on('phase', (p) => log.push(`${ctx.currentTime.toFixed(3)} == ${p}`));

  let started = false;
  let reset = false;
  const ui = [...job.ui];
  const changes = [...(job.umschalten ?? [])];
  const say = [...(job.sprich ?? [])];
  const step = async (t: number) => {
    if (changes.length && changes[0]![0] <= t) {
      const e = changes.shift()![1];
      log.push(`${t.toFixed(3)} == ${e}`);
      await Promise.all([speech.use(e), stage.use(e)]);
    }
    if (say.length && say[0]![0] <= t) {
      const id = say.shift()![1];
      const s = await speech.speak(id);
      log.push(`${t.toFixed(3)} == ${id}: ${s.toFixed(2)} s`);
    }
    while (ui.length && ui[0]![0] <= t) stage.ui(ui.shift()![1]);
    if (!started && t >= job.build) {
      started = true;
      stage.ui('start');
      if (!session.start()) log.push('Start abgelehnt');
    }
    if (job.reset !== undefined && !reset && t >= job.reset) {
      reset = true;
      stage.ui('zurueck');
      session.reset();
    }
    session.speed = job.speed.filter(([s]) => s <= t).at(-1)?.[1] ?? 1;
    session.update(1 / FPS);
    stage.frame();
  };
  for (let i = 1; i / FPS < job.seconds - 0.01; i++) {
    void ctx.suspend(i / FPS).then(async () => {
      await step(i / FPS);
      await new Promise((r) => setTimeout(r, 0));
      void ctx.resume();
    });
  }
  const buffer = await ctx.startRendering();
  stock.dispose();
  const pcm = new Float32Array(buffer.length * 2);
  const [l, r] = [buffer.getChannelData(0), buffer.getChannelData(1)];
  for (let i = 0; i < l.length; i++) {
    pcm[2 * i] = l[i]!;
    pcm[2 * i + 1] = r[i]!;
  }
  const bytes = new Uint8Array(pcm.buffer);
  let s = '';
  for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return { pcm: btoa(s), log, used: Object.fromEntries([...names_].sort()) };
}

function cameraMatrix(d: number, polar: number, azimuth: number): number[] {
  const p = (polar * Math.PI) / 180;
  const a = (azimuth * Math.PI) / 180;
  // z = from the target to the camera
  const z = [Math.sin(p) * Math.sin(a), Math.cos(p), Math.sin(p) * Math.cos(a)];
  const x = [Math.cos(a), 0, -Math.sin(a)];
  const y = [z[1]! * x[2]! - z[2]! * x[1]!, z[2]! * x[0]! - z[0]! * x[2]!, z[0]! * x[1]! - z[1]! * x[0]!];
  return [...x, 0, ...y, 0, ...z, 0, z[0]! * d, z[1]! * d + 0.1, z[2]! * d, 1];
}

(window as unknown as { mix: typeof mix }).mix = mix;
