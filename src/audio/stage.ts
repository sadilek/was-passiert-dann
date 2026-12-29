import { etappeMit } from '../app/zimmer.ts';
import { DT } from '../sim/index.ts';
import type { LevelDef, MaterialId, PartInstance, Placement, WorldId } from '../sim/index.ts';
import type { Session } from '../game/session.ts';
import { Ambience } from './ambience.ts';
import { EVENING } from './bank.ts';
import type { Bank, Edition } from './bank.ts';
import { Effects, recordPlaying, STATES } from './effects.ts';
import { Mixer } from './mixer.ts';
import type { Drone } from './mixer.ts';
import { Music } from './music.ts';
import type { Speech } from './speech.ts';
import { UiSounds } from './ui.ts';

export type Scene = WorldId | 'titel' | 'abspann';

/** The table behind the title runs in a loop; it should not shout. */
const TITLE_QUIET = -7;
/** Change of lasting machine noises once the level is solved, in dB. */
const AFTER = -9;

/**
 * Piece that belongs to a level: that of its room, or in the second notebook (levels 21 to 120) that of its stage. If the
 * edition has none, the room keeps its piece, on the second visit (stages 6 to 10) in its evening version. The machine behind the title has n = 0 and a goal, free building has none.
 */
export function pieceFor(l: Pick<LevelDef, 'n' | 'goal' | 'world'>, bank: Pick<Bank, 'piece'>): string {
  if (l.n === 0 && l.goal.length > 0) return 'titel';
  const stage = etappeMit(l.n);
  const journey = `reise-${String(stage).padStart(2, '0')}`;
  return bank.piece(journey) ? journey : stage > 5 ? l.world + EVENING : l.world;
}

/**
 * Sim ticks → audio time. The game steps several ticks per frame at once; without this, a row of dominoes would click in
 * the rhythm of the screen.
 */
class Timeline {
  private offset = 0;
  private speed = 1;
  /** A little more than one frame, so that a tick is still ahead when its frame is computed. */
  private static readonly AHEAD = 0.022;

  at(tick: number): number {
    return this.offset + (tick * DT) / this.speed;
  }
  sync(tick: number, now: number, speed: number, snap = false): void {
    const want = now + Timeline.AHEAD - (tick * DT) / speed;
    if (snap || speed !== this.speed || Math.abs(want - this.offset) > 0.05) this.offset = want;
    else this.offset += (want - this.offset) * 0.08;
    this.speed = speed;
  }
}

/** Everything audible, bound to one audio context. Also runs in an OfflineAudioContext (pipeline/audio/mix). */
export class SoundStage {
  readonly mixer: Mixer;
  readonly music: Music;
  readonly ambience: Ambience;
  private uiSounds: UiSounds;
  private effects: Effects;
  private time = new Timeline();
  private tick = 0;
  private speed = 1;
  private title = false;
  private wonAt = Infinity;
  private off: (() => void)[] = [];
  private known: Placement[] = [];
  private placed: Placement | null = null;

  constructor(readonly ctx: BaseAudioContext, private bank: Bank, private session: Session, private camera: () => ArrayLike<number>, private speech: Speech | null = null, tablet = false) {
    this.mixer = new Mixer(ctx, bank, ctx.destination, tablet);
    this.music = new Music(this.mixer, bank);
    this.ambience = new Ambience(this.mixer, bank, this.mixer.raum);
    speech?.connect(this.mixer);
    this.uiSounds = new UiSounds(this.mixer);
    this.effects = new Effects({
      play: (name, o) => this.mixer.play(name, { ...o, level: o.level + (this.title ? TITLE_QUIET : 0) }),
      duck: (level, hold, at) => !this.title && this.mixer.duck(level, hold, at),
    });
    this.off.push(
      session.on('level', (l) => this.level(l)),
      session.on('phase', (p) => this.phase(p)),
      session.on('change', () => this.changed()),
      session.on('sim', (e) => this.effects.event(e, session.world, this.time.at(e.tick), session.speed)),
    );
    if (session.level) {
      this.level(session.level);
      this.phase(session.phase);
    }
  }

  /** Room tone and reverb; `titel` and `abspann` only change the music. */
  scene(s: Scene): void {
    if (s === 'titel' || s === 'abspann') void this.music.want(s).catch(warn);
    else {
      this.mixer.setRoom(s);
      void this.ambience.want(s).catch(warn);
    }
  }

  /** Switches the edition while everything goes on. */
  async use(edition: Edition): Promise<void> {
    const change = await this.bank.use(edition);
    if (!change) return;
    void this.music.change().catch(warn);
    this.mixer.rebalance();
    if (!change.sounds) return;
    await change.sounds;
    this.mixer.refresh();
    this.ambience.refresh();
  }

  ui(name: string): void {
    this.uiSounds.play(name);
    if ((name === 'setzen' || name === 'einrasten') && this.placed) this.putDown(this.placed);
    this.placed = null;
  }

  private level(l: LevelDef): void {
    this.title = pieceFor(l, this.bank) === 'titel';
    // Also without setWorld(): the interface may have announced the room before the sound was loaded.
    this.scene(l.world);
    this.known = [...this.session.placements];
    this.placed = null;
    this.mixer.clearWorld();
    void this.music.want(pieceFor(l, this.bank)).catch(warn);
  }

  private phase(p: Session['phase']): void {
    const { session, music } = this;
    if (p === 'build') this.mixer.clearWorld();
    this.wonAt = p === 'won' ? this.ctx.currentTime : Infinity;
    if (p === 'run') {
      this.effects.reset(session.world);
      this.tick = session.world.tick;
      this.time.sync(this.tick, this.ctx.currentTime, session.speed, true);
    }
    if (this.title) return;
    if (p === 'build') music.build();
    else if (p === 'run') music.run();
    else if (p === 'failed') music.failed();
    else {
      // The rocket gets the first word, and a gramophone keeps the last one.
      const rocket = [...session.world.parts.values()].some((x) => x.def.id === 'rakete' && x.state['done'] === true);
      music.won(rocket ? 1.9 : 0.35, recordPlaying(session.world));
    }
  }

  private changed(): void {
    const now = this.session.placements;
    const before = new Map(this.known.map((p) => [p.id, p]));
    this.placed = now.find((p) => before.get(p.id) !== p) ?? this.placed;
    this.known = [...now];
  }

  /** A part put on the table sounds like what it is made of. */
  private putDown(p: Placement): void {
    const part = this.session.world.parts.get(p.id);
    const m = part && materialOf(part, this.session);
    if (m) this.mixer.play(`${['holz', m].sort().join('_')}_l`, { level: -28, pos: { x: p.x, y: p.y, z: p.z }, rate: 0.95 + Math.random() * 0.1, lowpass: 5000 });
  }

  /** Call once per rendered frame, after the simulation has moved on. */
  frame(): void {
    const { session, mixer, ctx } = this;
    const w = session.world;
    mixer.listen(this.camera());
    const live = Boolean(w) && session.phase !== 'build';
    const speed = live ? session.speed : 1;
    if (speed !== this.speed) {
      this.speed = speed;
      mixer.setSlow(speed < 1 ? Math.sqrt(speed) : speed ** 0.35);
      this.music.speed(speed);
    }
    if (live) {
      const ticks = Math.max(0, w.tick - this.tick);
      this.tick = w.tick;
      if (ticks > 0) {
        this.time.sync(w.tick, ctx.currentTime, session.speed);
        mixer.drones(this.quieter(this.effects.frame(w, ticks * DT, this.time.at(w.tick))));
      }
    } else if (w) mixer.drones(this.quieter(burning(w.parts.values())));
    mixer.frame();
    this.music.frame();
    this.speech?.frame();
    this.ambience.frame(!live || this.title);
  }

  /** Behind the title everything is softer. After a win the machines make room for the finale, except a gramophone: it is the finale. */
  private quieter(list: Drone[]): Drone[] {
    const less = this.title ? TITLE_QUIET : AFTER * Math.min(1, Math.max(0, this.ctx.currentTime - this.wonAt - 0.5) / 1.5);
    return less ? list.map((d) => (d.sound === 'grammophon_musik' ? d : { ...d, level: d.level + less })) : list;
  }

  dispose(): void {
    for (const f of this.off) f();
    this.music.dispose();
    this.ambience.dispose();
    this.mixer.dispose();
  }
}

/** Candles that already burn while building. */
function burning(parts: Iterable<PartInstance>): Drone[] {
  const out: Drone[] = [];
  for (const p of parts) {
    if (p.def.id !== 'kerze' || p.state['lit'] !== true) continue;
    const h = STATES['kerze']!(p, {}, 0);
    if (h && !Array.isArray(h)) out.push({ ...h, key: p.id, pos: h.pos ?? p.pos, level: h.level - 3 });
  }
  return out;
}

function materialOf(part: PartInstance, session: Session): MaterialId | null {
  const body = [...part.bodies.values()].find((b) => b.name !== 'root' && b.alive && b.rb.numColliders() > 0) ?? part.bodies.get('root');
  if (!body || body.rb.numColliders() === 0) return null;
  return session.world.colliderInfo(body.rb.collider(0))?.opts.material ?? null;
}

export const warn = (e: unknown): void => console.warn('Ton:', e);
