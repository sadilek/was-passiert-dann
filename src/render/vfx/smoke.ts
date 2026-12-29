import * as THREE from 'three/webgpu';
import { TABLE } from '../../sim/index.ts';
import { effectSprite, markEffect, ORDER } from '../engine-materials.ts';
import { T } from '../engine-tsl.ts';
import type { N } from '../engine-tsl.ts';
import type { Air } from './air.ts';
import { Pool } from './pool.ts';
import type { Vec } from './pool.ts';

export interface PuffOptions {
  velocity?: Vec;
  /** Seconds. */
  life: number;
  /** Diameter in metres at birth and at the end. */
  size: [number, number];
  /** Peak density 0…1. */
  opacity: number;
  /** Reflected colour, linear. White steam 0.9, powder smoke 0.6, soot 0.08. */
  color?: [number, number, number];
  /** Speed in m/s with which it rises once it has lost its own momentum. */
  rise?: number;
  /** How fast it loses its momentum, 1/s. */
  drag?: number;
  /** Metres of eddies. */
  turbulence?: number;
  /** 1 = still glowing hot at birth; cools down within a fraction of a second. */
  heat?: number;
  /** Seconds after which it is born. */
  delay?: number;
}

/** All smoke, steam and dust of a scene: one draw call. Lit from six sides by window, room and nearby flames. */
export class Smoke {
  readonly object: THREE.Sprite;
  readonly pool: Pool;

  /** `light`: cheaper shader for the tablet and the low quality level. */
  constructor(private air: Air, time: N, capacity: number, light = false) {
    this.pool = new Pool(capacity);
    const [a, b, c, d, e] = [0, 1, 2, 3, 4].map((i) => this.pool.row(i)) as [N, N, N, N, N];
    // c: size0 size1 seed opacity · d: colour, heat · e: rise drag turbulence –
    const seed = c.z;
    const age = time.sub(a.w);
    const t = age.div(b.w);
    const alive = t.greaterThanEqual(0).and(t.lessThan(1));
    const slow = T.exp(age.mul(e.y).negate()).oneMinus().div(e.y);
    const size = T.mix(c.x, c.y, t.clamp(0, 1).oneMinus().pow(2.4).oneMinus());
    const phase = seed.mul(97);
    const eddy = T.vec3(
      T.sin(age.mul(1.3).add(phase)).add(T.sin(age.mul(2.9).add(phase.mul(1.7))).mul(0.4)),
      T.sin(age.mul(1.1).add(phase.mul(2.3))).mul(0.5),
      T.cos(age.mul(1.5).add(phase.mul(0.7))).add(T.sin(age.mul(2.3).add(phase.mul(3.1))).mul(0.4)),
    ).mul(e.z).mul(age.mul(0.9).clamp(0, 1.6));
    const free = a.xyz.add(b.xyz.mul(slow)).add(T.vec3(0, e.x.mul(age.sub(T.exp(age.mul(-2.5)).oneMinus().div(2.5))), 0)).add(eddy);
    // rolls along the table and spills over its edge
    const over = T.vec2(free.x.abs().sub(TABLE.hx), free.z.abs().sub(TABLE.hz)).max(0).length();
    const floor = size.mul(0.27).sub(over.mul(1.1)).max(-0.86);
    const at = T.vec3(free.x, free.y.max(floor), free.z);
    const spin = seed.mul(40).sub(20).add(age.mul(seed.mul(13).fract().sub(0.5)).mul(0.9));

    // lighting in the frame of the sprite
    const m = T.cameraWorldMatrix;
    const right = m.element(0).xyz;
    const up = m.element(1).xyz;
    const ax = right.mul(T.cos(spin)).add(up.mul(T.sin(spin)));
    const ay = up.mul(T.cos(spin)).sub(right.mul(T.sin(spin)));
    const az = T.cameraPosition.sub(at).normalize();
    const pos: N[] = [T.vec3(0), T.vec3(0), T.vec3(0)];
    const neg: N[] = [T.vec3(0), T.vec3(0), T.vec3(0)];
    const add = (dir: N, light: N): void => {
      [ax, ay, az].forEach((axis, i) => {
        const w = dir.dot(axis);
        pos[i] = pos[i]!.add(light.mul(w.max(0).pow(2)));
        neg[i] = neg[i]!.add(light.mul(w.min(0).pow(2)));
      });
    };
    for (const l of air.points) {
      const to = l.position.sub(at);
      const d2 = to.lengthSq();
      const cut = d2.div(l.range.mul(l.range)).pow(2).oneMinus().clamp(0, 1).pow(2);
      const e = l.color.mul(cut).div(d2.max(size.mul(size).mul(0.16)).max(0.0022)).mul(0.36);
      add(to.normalize(), e.div(e.x.mul(0.4).add(1))); // a cloud right at a flame glows, but keeps its shape
    }
    const ambient = [ax, ay, az].flatMap((axis) => [axis, axis.negate()]).map((n) => {
      // paler than the room: many bounces inside the cloud wash out the colour of the light
      const l = air.ambient(n, at);
      return T.mix(T.vec3(l.dot(T.vec3(0.2126, 0.7152, 0.0722))), l, 0.45);
    });
    [0, 1, 2].forEach((i) => {
      pos[i] = T.varying(pos[i]!.add(ambient[i * 2]!));
      neg[i] = T.varying(neg[i]!.add(ambient[i * 2 + 1]!));
    });
    const key = air.key(at);
    const k = [ax, ay, az].map((axis) => key.direction.dot(axis));
    const kp = T.varying(T.vec3(...k.map((w) => w.max(0).pow(2))).mul(key.falloff));
    const kn = T.varying(T.vec3(...k.map((w) => w.min(0).pow(2))).mul(key.falloff));
    const corner = T.positionGeometry.xy.mul(size).mul(GROW);
    const placed = T.varying(T.vec4(at.add(ax.mul(corner.x)).add(ay.mul(corner.y)), size));
    const world = placed.xyz;

    // fragment: one of sixteen clouds, slowly warped, eaten away from its thin parts
    // (packed: a vertex shader may hand over no more than 16 values)
    const near = at.sub(T.cameraPosition).length().div(size.max(0.02)).smoothstep(0.35, 1.1);
    const state = T.varying(T.vec4(t, seed, age, c.w.mul(near)));
    const [life, vSeed, vAge, strength] = [state.x, state.y, state.z, state.w];
    const uv = T.uv();
    const vSize = placed.w;
    const vToEye = T.cameraPosition.sub(world).normalize();
    const cell = vSeed.mul(16).floor();
    const wob = T.vec2(T.sin(uv.y.mul(9).add(vAge.mul(1.9)).add(vSeed.mul(50))), T.sin(uv.x.mul(8).sub(vAge.mul(1.6)).add(vSeed.mul(80)))).mul(0.016).mul(vAge.min(1.5));
    const q = uv.add(wob).clamp(0.006, 0.994);
    const st = T.vec2(cell.mod(4).add(q.x), T.float(3).sub(cell.div(4).floor()).add(q.y)).div(4);
    const rawA = T.texture(air.puffA, st);
    const rawB = T.texture(air.puffB, st);
    // more relief than the scattering simulation gives: the game's smoke is thin and would look flat
    const A = T.vec4(rawA.rgb.pow(1.35).mul(1.2), rawA.a);
    const B = T.vec4(rawB.rgb.pow(1.35).mul(1.2), 1);
    // A second cloud drifts through the first one and thins it out here and there, so that the inside keeps moving.
    const turn = vAge.mul(0.35).add(vSeed.mul(31));
    const r2 = q.sub(0.5).mul(0.62);
    const q2 = T.vec2(r2.x.mul(T.cos(turn)).sub(r2.y.mul(T.sin(turn))), r2.x.mul(T.sin(turn)).add(r2.y.mul(T.cos(turn)))).add(0.5);
    const cell2 = cell.add(7).mod(16);
    const holes = T.texture(air.puffA, T.vec2(cell2.mod(4).add(q2.x), T.float(3).sub(cell2.div(4).floor()).add(q2.y)).div(4)).g;
    // Optical thickness → coverage. Thin smoke stays see-through up to its middle, thick smoke gets a crisp outline.
    const thick = A.a.mul(A.a).mul(TMAX).mul(holes.mul(1.5).add(0.25)).sub(life.mul(life).mul(1.1)).max(0);
    const gain = strength.clamp(0, 0.985).oneMinus().log().negate().div(TYPICAL);
    const body = T.exp(thick.mul(gain).negate()).oneMinus();
    // The tablet has no depth buffer to fade against, so the table and the floor get their own soft edge.
    const board = world.x.abs().lessThan(TABLE.hx).and(world.z.abs().lessThan(TABLE.hz)).and(world.y.greaterThan(-0.06));
    const rest = board.select(world.y, world.y.add(0.9)).smoothstep(0.0, vSize.mul(0.16).add(0.002));
    const fade = life.smoothstep(0, 0.05).mul(life.oneMinus().smoothstep(0, 0.6));
    // The shadow of the window frame falls on a volume, not on a flat picture: look it up at different depths.
    const depth = B.g.sub(0.45).mul(vSize);
    const visible = light ? key.shadow(world.add(vToEye.mul(depth.mul(0.9)))) : key.shadow(world.add(vToEye.mul(depth.mul(0.9)))).add(key.shadow(world.add(vToEye.mul(depth.mul(0.5).sub(vSize.mul(0.22)))).add(T.vec3(0, 1, 0).mul(vSize.mul(0.2))))).mul(0.5);
    const kl = kp.x.mul(A.r).add(kn.x.mul(A.g)).add(kp.y.mul(A.b)).add(kn.y.mul(B.r)).add(kp.z.mul(B.g)).add(kn.z.mul(B.b).mul(1.6));
    const lit = key.color.mul(kl).mul(visible).add(pos[0]!.mul(A.r)).add(neg[0]!.mul(A.g)).add(pos[1]!.mul(A.b)).add(neg[1]!.mul(B.r)).add(pos[2]!.mul(B.g)).add(neg[2]!.mul(B.b).mul(1.4));
    const look = T.varying(T.vec4(d.xyz, d.w.mul(T.exp(age.mul(-7)))));
    // hot gas: white-yellow core, orange, then dull red in the cracks
    const hot = look.w.mul(A.a.mul(B.g).mul(1.7));
    const glow = T.vec3(1, 0.36, 0.07).mul(hot.pow(1.6).mul(26)).add(T.vec3(1, 0.75, 0.4).mul(hot.sub(0.55).max(0).mul(60)));

    const mat = effectSprite({
      color: lit.mul(look.xyz).add(glow), opacity: body.mul(fade).mul(rest), additive: false, soft: 0.05,
      position: at, scale: alive.select(size.mul(GROW), T.float(0)), rotation: spin,
    });
    mat.name = 'Rauch';
    this.object = new THREE.Sprite(mat);
    this.object.name = 'Rauch';
    this.object.count = capacity;
    this.object.frustumCulled = false;
    this.object.renderOrder = ORDER.smoke;
    markEffect(this.object);
  }

  puff(at: Vec, o: PuffOptions): void {
    const { dice } = this.air;
    const v = o.velocity ?? ZERO;
    const c = o.color ?? GREY;
    this.pool.write(at, this.air.now + (o.delay ?? 0), v, o.life, o.size[0], o.size[1], dice.next(), o.opacity,
      c[0], c[1], c[2], o.heat ?? 0, o.rise ?? 0.05, Math.max(0.05, o.drag ?? 2), o.turbulence ?? 0.02, 0);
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
/** The picture of a cloud does not fill its square. */
const GROW = 1.25;
/** Scale of the density in the atlas, see pipeline/vfx/rauch.py. */
const TMAX = 7;
/** Optical thickness in the middle of an average puff. */
const TYPICAL = 4;
const ZERO: Vec = { x: 0, y: 0, z: 0 };
const GREY: [number, number, number] = [0.62, 0.61, 0.6];
