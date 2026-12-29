import { DT, withIds } from '../sim/index.ts';
import type { LevelDef, Placement, SimEvent } from '../sim/index.ts';
import { LEVELS } from '../levels/index.ts';
import type { CameraPose, Engine } from '../render/engine.ts';
import type { App } from '../ui/app.ts';
import type { Session } from './session.ts';

/**
 * window.__game: scripted control for tools/shot.ts and play tests. With `?dev` in the URL the frame loop does not
 * advance the simulation by itself; `advance()` steps it deterministically instead. With `?dev&ui=1` the real interface
 * runs on top (see src/main.ts); `app` is then set, and `pixel()`/`where()` tell a test where to put the pointer.
 */
export function installDevApi(session: Session, engine: Engine) {
  /** Everything that has happened since the last start. */
  const log: SimEvent[] = [];
  session.on('sim', (e) => log.push(e));
  session.on('phase', (p) => { if (p === 'run') log.length = 0; });
  const api = {
    ready: false,
    app: null as App | null,
    session, engine, log,
    async level(n: number) {
      const l = LEVELS.find((x) => x.n === n);
      if (!l) throw new Error(`Level ${n} gibt es nicht`);
      await api.custom(l);
    },
    /** Any ad-hoc level, e.g. to look at a single part. */
    async custom(l: Partial<LevelDef>) {
      const full: LevelDef = {
        n: 0, world: 'werkstatt', title: 'Test', goalText: '', story: '', goal: [{ part: '_none', state: 'x' }], fixed: [],
        inventory: [], solution: [], hints: ['', '', ''], parParts: 1, ...l,
      };
      if (full.goal[0]?.part === '_none') full.goal = [];
      await engine.setWorld(full.world);
      session.load(full);
      await engine.sync(session);
      if (full.camera) engine.setCamera(full.camera);
    },
    async place(list: Omit<Placement, 'id'>[]) {
      const ok = list.map((p) => session.add(p) !== null);
      await engine.sync(session);
      return ok;
    },
    async solve() {
      return api.place(withIds(session.level.solution).map(({ id: _id, ...p }) => p));
    },
    start: () => session.start(),
    reset: async () => {
      session.reset();
      await engine.sync(session);
    },
    /** Steps the running simulation by exactly this many seconds. */
    advance(seconds: number) {
      const s = session.speed;
      session.speed = 1;
      for (let i = Math.round(seconds / DT); i > 0; i -= 12) session.update(Math.min(i, 12) * DT + 1e-9);
      session.speed = s;
    },
    /** World point → CSS pixels, for real pointer input in tests. Only with the interface. */
    pixel(x: number, y: number, z: number): [number, number] {
      const p = api.app!.stage.project({ x, y, z });
      return [p.x, p.y];
    },
    /** Pointer position on a placed or fixed part: the middle of what is visible of it. */
    where(id: string): [number, number] {
      const p = [...session.level.fixed, ...session.placements].find((q) => q.id === id);
      if (!p) throw new Error(`Teil ${id} steht nicht auf dem Tisch`);
      const b = api.app!.stage.screenBox(p);
      return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
    },
    camera: (c: CameraPose) => engine.setCamera(c),
    state: () => ({
      phase: session.phase, time: session.world.time,
      parts: Object.fromEntries([...session.world.parts].map(([k, p]) => [k, p.state])),
    }),
  };
  (window as unknown as { __game: typeof api }).__game = api;
  return api;
}
export type DevApi = ReturnType<typeof installDevApi>;
