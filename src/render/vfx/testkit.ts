import type { Session } from '../../game/session.ts';
import type * as THREE from 'three/webgpu';
import type { Engine } from '../engine.ts';
import type { N } from '../engine-tsl.ts';
import type { ViewContext } from '../view.ts';
import { vfx } from './index.ts';
import type { Vfx } from './index.ts';

/**
 * Every effect on its own, for judging it and as a living example. Development only:
 *   npm run shot -- --parts '[]' --settle 2 --t 0,0.05,0.3,1 --eval "await (await import('/src/render/vfx/testkit.ts')).play(g.engine, 'explosion')"
 * The effect starts with the simulation (first --t above 0).
 */
export async function play(engine: Engine, name: keyof typeof SHOWS): Promise<boolean> {
  const ctx = (engine as N).ctx as ViewContext;
  const fx = vfx(ctx);
  const step = SHOWS[name](fx, ctx);
  const render = engine.render.bind(engine);
  // compile everything while it is still invisible, like the engine does for views
  const hidden: THREE.Object3D[] = [];
  fx.root.traverse((o) => {
    if (o.visible) return;
    o.visible = true;
    hidden.push(o);
  });
  const done = engine.post?.compile();
  for (const o of hidden) o.visible = false;
  await done;
  let before = ctx.now();
  let begun = -1;
  let idle = 1;
  engine.render = (dt: number) => {
    const now = ctx.now();
    // one frame after the start: in the first one the views clear the table
    if ((engine as N).session?.phase === 'build') idle = 1;
    else if (begun < 0 && idle-- <= 0) begun = now;
    if (begun >= 0) step(now - begun, now - before);
    fx.tick(now - before);
    before = now;
    return render(dt);
  };
  return true;
}

type Step = (t: number, dt: number) => void;
const once = (f: () => void): Step => {
  let done = false;
  return () => {
    if (done) return;
    done = true;
    f();
  };
};

const SHOWS = {
  explosion: (fx: Vfx): Step => once(() => fx.explosion({ x: 0, y: 0.03, z: 0 })),
  kanone: (fx: Vfx): Step => once(() => fx.muzzle({ x: 0, y: 0.15, z: 0 }, { x: 0.866, y: 0.5, z: 0 })),
  ballon: (fx: Vfx): Step => once(() => fx.pop({ x: 0, y: 0.3, z: 0 }, 0.11, '#C8372D')),
  staub: (fx: Vfx): Step => once(() => fx.dust({ x: 0, y: 0, z: 0 }, 1)),
  wasser: (fx: Vfx): Step => once(() => fx.splash({ x: 0, y: 0.05, z: 0 })),
  konfetti: (fx: Vfx): Step => once(() => fx.confetti({ x: 0, y: 0.05, z: 0 })),
  goldregen: (fx: Vfx): Step => once(() => fx.goldRain()),
  dampf: (fx: Vfx): Step => once(() => fx.wisp({ x: 0, y: 0.05, z: 0 })),
  funken: (fx: Vfx): Step => once(() => fx.sparks({ x: 0, y: 0.05, z: 0 }, { count: 60, speed: 2 })),
  flammen: (fx: Vfx, ctx: ViewContext): Step => {
    const list = [
      { height: 0.045, width: 0.27, rough: 0.12 }, { height: 0.032, width: 0.36, rough: 0.4 },
      { height: 0.017, width: 0.52, rough: 1 }, { height: 0.045, width: 0.27, rough: 0.12 },
    ].map((o, i) => {
      const f = fx.flame(o);
      f.position.set(-0.09 + i * 0.06, 0.01, 0);
      if (i === 3) f.lean.set(0.7, 0, 0);
      return f;
    });
    const light = ctx.lights.acquire({ color: 0xffc169, intensity: 0, range: 1.2, flicker: 1 });
    light.position.set(0, 0.04, 0);
    return () => {
      for (const f of list) f.strength = 1;
      light.intensity = 0.16;
    };
  },
  lunte: (fx: Vfx): Step => {
    const f = fx.fuse();
    return (t) => {
      f.on = true;
      f.position.set(-0.15 + 0.15 * t, 0.007, 0);
    };
  },
  rakete: (fx: Vfx): Step => {
    const e = fx.exhaust();
    return (t) => {
      e.power = Math.min(1, t * 6);
      e.ground = 0.01;
      e.position.set(0, 0.026 + 0.3 * t * t + 0.5 * t ** 3, 0);
    };
  },
};

/** Test flames that burn for the first moments after the start: [x, y, z, radius?] in world space. For `--eval`. */
export function kindle(session: Session, spots: [number, number, number, number?][], seconds = 0.7): true {
  const start = session.start.bind(session);
  session.start = () => {
    const ok = start();
    session.start = start;
    const { world } = session;
    const part = { ...[...world.parts.values()][0]!, id: '_flamme' }; // a part does not feel its own heat
    for (const [x, y, z, radius] of spots) world.heatSources.push({ part, pos: () => ({ x, y, z }), radius: radius ?? 0.03, active: () => world.time < seconds });
    return ok;
  };
  return true;
}

/** Gives balls a push right after the start: { id: [vx, vy, vz] }. For `--eval`. */
export function shove(session: Session, speeds: Record<string, [number, number, number]>): true {
  const start = session.start.bind(session);
  session.start = () => {
    const ok = start();
    session.start = start;
    for (const [id, [x, y, z]] of Object.entries(speeds)) session.world.part(id).bodies.get('kugel')!.rb.setLinvel({ x, y, z }, true);
    return ok;
  };
  return true;
}
