import * as THREE from 'three/webgpu';
import { TABLE } from '../../sim/index.ts';
import { effectSprite, markEffect, ORDER } from '../engine-materials.ts';
import { T } from '../engine-tsl.ts';
import type { N } from '../engine-tsl.ts';
import type { Air } from './air.ts';
import { Pool } from './pool.ts';
import type { Vec } from './pool.ts';

export interface SparkOptions {
  velocity: Vec;
  life: number;
  /** Thickness in metres; the streak is as long as the spark flies in 1/60 s, at least this. */
  size?: number;
  /** Linear, far above 1. */
  color?: [number, number, number];
  /** 1 = falls like a stone, 0 = floats (all but: the shader needs a landing time). */
  weight?: number;
  /** 1/s, air resistance. */
  drag?: number;
  /** 0…1: how lively it glitters. */
  glitter?: number;
  delay?: number;
}

/** Every glowing speck of a scene: one draw call. Sparks fly in arcs, hit the table (or the floor beside it) and hop once. */
export class Sparks {
  readonly object: THREE.Sprite;
  readonly pool: Pool;

  constructor(private air: Air, time: N, capacity: number) {
    this.pool = new Pool(capacity);
    const [a, b, c, d] = [0, 1, 2, 3].map((i) => this.pool.row(i)) as [N, N, N, N];
    // c: size seed drag weight · d: colour, glitter
    const age = time.sub(a.w);
    const t = age.div(b.w);
    const alive = t.greaterThanEqual(0).and(t.lessThan(1));
    const g = c.w.mul(9.81);
    // Drag acts sideways and on the way up; the fall is that of a free body, which keeps the landing time exact.
    const reach = (s: N): N => T.exp(s.mul(c.z).negate()).oneMinus().div(c.z);
    const flat = (s: N): N => a.xz.add(b.xz.mul(reach(s)));
    const vy = b.y.div(c.z.mul(0.12).add(1));
    const land = (floor: N): N => vy.add(T.sqrt(vy.mul(vy).add(g.mul(2).mul(a.y.sub(floor).max(0.0001))))).div(g.max(0.05));
    const onTable = land(T.float(0));
    const p = flat(onTable);
    const inside = p.x.abs().lessThan(TABLE.hx).and(p.y.abs().lessThan(TABLE.hz)).and(a.y.greaterThan(-0.01));
    const floor = inside.select(T.float(0.001), T.float(-0.899));
    const hit = inside.select(onTable, land(T.float(-0.9)));
    const up = g.mul(hit).sub(vy).mul(c.y.mul(0.25).add(0.18)); // what is left of the speed after the impact
    const path = (s: N): N => {
      const u = s.sub(hit).max(0);
      const first = a.y.add(vy.mul(s)).sub(g.mul(s).mul(s).mul(0.5));
      const second = floor.add(up.mul(u).sub(g.mul(u).mul(u).mul(0.5)).max(0));
      const q = flat(s.min(hit)).add(b.xz.mul(reach(u)).mul(T.exp(hit.mul(c.z).negate())).mul(0.35));
      return T.vec3(q.x, s.lessThan(hit).select(first, second), q.y);
    };
    const at = path(age);
    const before = path(age.sub(1 / 70).max(0));
    // streak from where it was to where it is, seen by the camera
    const va = T.cameraViewMatrix.mul(T.vec4(at, 1)).xyz;
    const vb = T.cameraViewMatrix.mul(T.vec4(before, 1)).xyz;
    const dir = va.xy.sub(vb.xy);
    const len = dir.length();
    const cool = t.clamp(0, 1).oneMinus();
    const flicker = T.sin(age.mul(c.y.mul(60).add(50)).add(c.y.mul(90))).mul(0.5).add(0.5).mul(d.w).oneMinus().add(d.w.mul(0.2));
    // never thinner than about a pixel; fainter instead
    const wide = c.x.max(va.z.negate().mul(0.0009));
    const thin = c.x.div(wide);
    const bright = T.varying(cool.pow(1.4).mul(flicker).mul(thin));
    const col = T.varying(d.xyz.mul(T.mix(T.vec3(1, 0.42, 0.22), T.vec3(1), cool.pow(0.8))));
    const uv = T.uv();
    const ratio = T.varying(len.add(wide).div(wide));
    // capsule with a bright core
    const q = T.vec2(uv.x.sub(0.5).abs().mul(ratio).sub(ratio.sub(1).mul(0.5)).max(0), uv.y.sub(0.5));
    const body = q.length().mul(2).smoothstep(1, 0.05).pow(1.5);
    const mat = effectSprite({
      color: col.mul(bright), opacity: body, soft: 0, position: at.add(before).mul(0.5),
      scale: alive.select(T.vec2(len.add(wide), wide), T.vec2(0)), rotation: T.atan(dir.y, dir.x),
    });
    mat.name = 'Funken';
    this.object = new THREE.Sprite(mat);
    this.object.name = 'Funken';
    this.object.count = capacity;
    this.object.frustumCulled = false;
    this.object.renderOrder = ORDER.sparks;
    markEffect(this.object);
  }

  spark(at: Vec, o: SparkOptions): void {
    const { dice } = this.air;
    const c = o.color ?? GOLD;
    this.pool.write(at, this.air.now + (o.delay ?? 0), o.velocity, o.life, o.size ?? 0.0012, dice.next(), Math.max(0.05, o.drag ?? 1.2), Math.max(0.0051, o.weight ?? 1),
      c[0], c[1], c[2], o.glitter ?? 0.3);
  }

  flush(): void {
    this.pool.flush();
  }

  clear(): void {
    this.pool.clear();
  }

  dispose(): void {
    this.object.removeFromParent();
    this.object.material.dispose();
  }
}
const GOLD: [number, number, number] = [34, 15, 4.2];
