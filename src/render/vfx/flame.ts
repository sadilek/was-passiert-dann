import * as THREE from 'three/webgpu';
import { effectMaterial, markEffect, ORDER } from '../engine-materials.ts';
import { T } from '../engine-tsl.ts';
import type { N } from '../engine-tsl.ts';

export interface FlameOptions {
  /** Metres from the root to the tip. Candle 0.045, match 0.032, fuse 0.016. */
  height: number;
  /** Width as a share of the height. */
  width?: number;
  /** 0 = calm candle, 1 = ragged and restless. */
  rough?: number;
}

/** A burning flame. Set `position` (world, root of the flame) and `strength` every frame; `release()` when done. */
export class Flame {
  readonly position = new THREE.Vector3();
  /** 0 = out, 1 = burning. Small values are a small flame. */
  strength = 0;
  /** Sideways lean in flame heights, for example from wind or from its own movement. */
  readonly lean = new THREE.Vector3();
  height: number;
  width: number;
  rough: number;
  readonly seed: number;
  constructor(private owner: { drop(f: Flame): void }, o: FlameOptions, seed: number) {
    this.height = o.height;
    this.width = o.width ?? 0.3;
    this.rough = o.rough ?? 0.15;
    this.seed = seed;
  }
  release(): void {
    this.owner.drop(this);
  }
}

const MAX = 40;
const STRIDE = 12;
/** Half width of the box around a flame, in flame heights. */
const HALF = 0.42;

/**
 * All flames of a scene as small ray-marched volumes: they look right from every side, also from above. One draw call.
 */
export class Flames {
  readonly list = new Set<Flame>();
  readonly object: THREE.Mesh;
  private data = new Float32Array(MAX * STRIDE);
  readonly buffer = new THREE.InstancedInterleavedBuffer(this.data, STRIDE, 1);
  private made = 0;

  /** `steps`: samples per ray. */
  constructor(time: N, steps = 14) {
    const row = (i: number): N => T.instancedBufferAttribute(this.buffer, 'vec4', STRIDE, i * 4);
    const [a, b, c] = [row(0), row(1), row(2)]; // a: root, height · b: lean x z, strength, seed · c: width, rough
    const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const lp = T.positionGeometry;
    const h = a.w;
    const shape = T.vec3(lp.x.mul(2 * HALF), lp.y.mul(1.2).sub(0.08), lp.z.mul(2 * HALF));
    const world = a.xyz.add(T.vec3(shape.x.add(b.x.mul(shape.y)), shape.y, shape.z.add(b.y.mul(shape.y))).mul(h));

    const root = T.varying(a.xyz);
    const H = T.varying(h);
    const lean = T.varying(b.xy);
    const S = T.varying(b.z);
    const seed = T.varying(b.w);
    const wide = T.varying(c.x);
    const rough = T.varying(c.y);
    const out = T.varying(world);

    const color = T.Fn(() => {
      // into the box: metres → flame heights, then undo the lean, which keeps straight lines straight
      const flat = (p: N): N => T.vec3(p.x.sub(lean.x.mul(p.y)), p.y, p.z.sub(lean.y.mul(p.y)));
      const o = flat(T.cameraPosition.sub(root).div(H)).toVar();
      const d = flat(out.sub(root).div(H)).sub(o).normalize().toVar();
      const inv = T.vec3(1).div(d);
      const lo = T.vec3(-HALF, -0.08, -HALF).sub(o).mul(inv).toVar();
      const hi = T.vec3(HALF, 1.12, HALF).sub(o).mul(inv).toVar();
      const mn = lo.min(hi);
      const mx = lo.max(hi);
      const t0 = mn.x.max(mn.y).max(mn.z).max(0).toVar();
      const t1 = mx.x.min(mx.y).min(mx.z).toVar();
      const step = t1.sub(t0).max(0).div(steps).toVar();
      const jit = T.interleavedGradientNoise(T.screenCoordinate.xy).toVar();
      const tm = time.add(seed.mul(17)).toVar();
      // restless height: two incommensurable swings and a rare duck
      const breathe = T.sin(tm.mul(7.3)).mul(0.035).add(T.sin(tm.mul(12.7).add(1)).mul(0.025)).add(T.sin(tm.mul(23)).mul(0.05).mul(rough)).toVar();
      const tall = S.mul(breathe.add(0.96)).max(0.02).toVar();
      const sum = T.vec3(0).toVar();
      T.Loop({ start: T.int(0), end: T.int(steps), type: 'int', condition: '<' }, ({ i }: { i: N }) => {
        const p = o.add(d.mul(t0.add(step.mul(T.float(i).add(jit))))).toVar();
        const y = p.y.div(tall).toVar();
        const k = y.max(0).toVar();
        // travelling waves, growing towards the tip
        const sway = T.vec2(
          T.sin(k.mul(4.2).sub(tm.mul(8.5))).mul(0.030).add(T.sin(k.mul(9).sub(tm.mul(15))).mul(rough.mul(0.05))),
          T.cos(k.mul(3.8).sub(tm.mul(7.1)).add(2)).mul(0.030).add(T.sin(k.mul(8).sub(tm.mul(13)).add(4)).mul(rough.mul(0.05))),
        ).mul(k.mul(k)).add(lean.mul(k.mul(k).sub(k)).mul(0.55));
        const q = p.xz.sub(sway).toVar();
        const ang = T.atan(q.y, q.x);
        const tongues = T.sin(ang.mul(3).add(k.mul(7)).sub(tm.mul(19))).mul(rough).mul(0.22).mul(k).add(1);
        const w = wide.mul(0.5).mul(T.sqrt(S)).mul(k.add(0.03).pow(0.5)).mul(k.oneMinus().max(0).pow(0.72)).mul(2.05).mul(tongues).max(0.0004).toVar();
        const r = q.length().div(w).toVar();
        const inside = r.smoothstep(1.05, 0.62).toVar();
        const above = y.smoothstep(-0.03, 0.03);
        // hollow, dark cone around the wick; bright mantle above it
        const dark = q.length().div(w.mul(0.9)).oneMinus().clamp(0, 1).mul(k.smoothstep(0.34, 0.04));
        const core = r.smoothstep(0.95, 0.1).mul(k.smoothstep(0.10, 0.36)).mul(k.smoothstep(1.0, 0.45));
        const blue = k.smoothstep(0.30, 0.02).mul(r.smoothstep(0.35, 0.95)).mul(inside);
        const mantle = inside.mul(dark.mul(0.85).oneMinus()).mul(k.smoothstep(0.02, 0.26));
        const c1 = T.mix(T.vec3(1, 0.42, 0.045), T.vec3(1, 0.27, 0.015), k.smoothstep(0.45, 1.0));
        sum.addAssign(c1.mul(mantle).mul(3.4).add(T.vec3(1, 0.62, 0.15).mul(core.mul(9.5))).add(T.vec3(0.05, 0.16, 1).mul(blue.mul(1.1))).mul(above));
      });
      // brightness does not depend on the size of the flame, only on its proportions
      return sum.mul(step).div(wide.max(0.05)).mul(S.smoothstep(0, 0.25));
    })();

    const mat = effectMaterial({ color, soft: 0, position: world });
    mat.name = 'Flamme';
    this.object = new THREE.Mesh(box, mat);
    this.object.name = 'Flammen';
    this.object.frustumCulled = false;
    this.object.renderOrder = ORDER.fire;
    (this.object as N).count = 1;
    this.object.visible = false;
    markEffect(this.object);
  }

  add(o: FlameOptions): Flame {
    this.made++;
    const f = new Flame(this, o, (this.made * 0.6180339) % 1);
    this.list.add(f);
    return f;
  }

  /** The last one takes the picture with it: nobody may be left to call update(). */
  drop(f: Flame): void {
    this.list.delete(f);
    if (!this.list.size) this.object.visible = false;
  }

  update(): void {
    let n = 0;
    for (const f of this.list) {
      if (f.strength <= 0.004 || n >= MAX) continue;
      this.data.set([f.position.x, f.position.y, f.position.z, f.height, f.lean.x, f.lean.z, Math.min(1.2, f.strength), f.seed, f.width, f.rough], n * STRIDE);
      n++;
    }
    this.object.visible = n > 0;
    (this.object as N).count = Math.max(1, n);
    if (n) this.buffer.needsUpdate = true;
  }

  dispose(): void {
    this.object.removeFromParent();
    this.object.geometry.dispose();
    (this.object.material as THREE.Material).dispose();
  }
}
