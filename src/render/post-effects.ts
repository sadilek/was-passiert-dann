import * as THREE from 'three/webgpu';
import { T } from './engine-tsl.ts';
import type { N } from './engine-tsl.ts';
import type { Environment } from './environment.ts';
import type { KeyShadow } from './environment-shadow.ts';
import { ScreenPass } from './post-pass.ts';
import type { PassOptions } from './post-pass.ts';
import type { Look } from './post.ts';

type Add = <P extends { dispose(): void }>(p: P) => P;

/** Fraction of the image height that the largest bokeh disc covers (radius). Mirrors MAX_COC in post.ts. */
const MAX_COC = 0.016;

/**
 * Light shafts of the key light: marches from the camera to the first surface and collects what the shadow maps let
 * through. rgb = scattered light, a = distance of the surface for edge-aware upsampling.
 */
export function godrays(
  key: KeyShadow, depth: N, camera: THREE.PerspectiveCamera, env: Environment, look: Look, steps: number, scale: () => number,
): ScreenPass {
  const projInv = T.uniform(camera.projectionMatrixInverse);
  const world = T.uniform(camera.matrixWorld);
  const eye = T.uniform(new THREE.Vector3()).onRenderUpdate((_: unknown, self: N) => self.value.setFromMatrixPosition(camera.matrixWorld));
  const light = T.uniform(new THREE.Color()).onRenderUpdate((_: unknown, self: N) => self.value.copy(key.light.color).multiplyScalar(key.light.intensity));
  return new ScreenPass('Lichtstrahlen', { scale }, () => T.Fn(() => {
    const uv = T.uv();
    const d = depth.sample(uv).r.toVar();
    const p = T.getViewPosition(uv, d.min(0.99999), projInv).toVar();
    const wp = world.mul(T.vec4(p, 1)).xyz.toVar();
    const ray = wp.sub(eye).toVar();
    const len = ray.length().toVar();
    const dir = ray.div(len).toVar();
    // Clip to the room: outside there is no dust in the air.
    const inv = T.vec3(1).div(dir.abs().max(1e-5).mul(dir.lessThan(0).select(T.vec3(-1), T.vec3(1))));
    const t = env.boxMax.sub(eye).mul(inv).max(env.boxMin.sub(eye).mul(inv)).toVar();
    const end = len.min(t.x.min(t.y).min(t.z).max(0)).toVar();
    const ds = end.div(steps).toVar();
    const jitter = T.interleavedGradientNoise(T.screenCoordinate.xy.add(look.frame.mul(5.588238)));
    const sum = T.float(0).toVar();
    T.Loop({ start: T.int(0), end: T.int(steps), type: 'int', condition: '<' }, ({ i }: { i: N }) => {
      const at = eye.add(dir.mul(ds.mul(T.float(i).add(jitter)))).toVar();
      const drift = T.vec3(look.frame.mul(0.0006), look.frame.mul(-0.0003), 0);
      const dust = T.mx_noise_float(at.mul(2.3).add(drift)).mul(0.45).add(1);
      const fall = key.spot ? T.float(1).div(key.toLight.sub(at).lengthSq().max(0.05)) : T.float(1);
      sum.addAssign(key.hard(at).mul(dust).mul(fall));
    });
    // Forward scattering: shafts light up when looking towards the source.
    const c = dir.dot(key.directionTo(wp));
    const g = 0.55;
    const phase = T.float(1 - g * g).div(T.float(1 + g * g).sub(c.mul(2 * g)).pow(1.5)).mul(0.08).add(0.03);
    const amount = sum.mul(ds).mul(phase).mul(look.rayDensity).mul(0.055);
    return T.vec4(light.mul(look.rayColor).mul(amount), p.z.negate());
  })());
}

/**
 * Depth of field at half the canvas size. `image.a` carries the signed blur radius (0…1, 0.5 = sharp) through the
 * temporal filter, so its edges are as stable as the picture itself.
 */
export function depthOfField(image: N, enabled: boolean, add: Add): { half: ScreenPass; blurred: ScreenPass | null } {
  const half = add(new ScreenPass('Halbbild', { scale: 0.5 }, () => T.Fn(() => {
    const uv = T.uv();
    const o = T.vec2(0.5).div(T.screenSize);
    const sum = T.vec4(0).toVar();
    const coc = T.float(0).toVar();
    for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
      const t = image.sample(uv.add(o.mul(T.vec2(x, y)))).toVar();
      const w = T.float(1).div(t.rgb.dot(T.vec3(0.3, 0.6, 0.1)).mul(0.25).add(1));
      sum.addAssign(T.vec4(t.rgb.mul(w), w));
      const s = t.a.mul(2).sub(1).toVar();
      coc.assign(s.abs().greaterThan(coc.abs()).select(s, coc));
    }
    return T.vec4(sum.rgb.div(sum.a), coc);
  })()));
  if (!enabled) return { half, blurred: null };

  // How far foreground blur reaches into its surroundings.
  const near = add(new ScreenPass('Unschärfe vorn', { scale: 1 / 16, format: THREE.RedFormat }, () => T.Fn(() => {
    const uv = T.uv();
    const o = T.vec2(1).div(T.screenSize);
    const m = T.float(0).toVar();
    for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) {
      m.assign(m.max(half.tex.sample(uv.add(o.mul(T.vec2(x * 0.5, y * 0.5)))).a.negate()));
    }
    return m;
  })()));

  const taps = 42;
  const gather = add(new ScreenPass('Unschärfe', { scale: 0.5 }, () => T.Fn(() => {
    const uv = T.uv();
    const c = half.tex.sample(uv).toVar();
    const maxR = T.screenSize.y.mul(MAX_COC).toVar();
    const o = T.vec2(1).div(T.vec2(near.tex.size())).toVar();
    const reach = T.float(0).toVar();
    for (const [x, y] of [[0, 0], [-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]] as const) {
      reach.assign(reach.max(near.tex.sample(uv.add(o.mul(T.vec2(x, y)))).r));
    }
    const farC = c.a.max(0).mul(maxR).toVar();
    const R = farC.max(reach.mul(maxR)).toVar();
    const out = T.vec4(c.rgb, 0).toVar();
    T.If(R.greaterThan(0.6), () => {
      const bg = T.vec4(c.rgb, 1).mul(0.6).toVar();
      const fg = T.vec4(0).toVar();
      T.Loop({ start: T.int(0), end: T.int(taps), type: 'int', condition: '<' }, ({ i }: { i: N }) => {
        const off = T.vogelDiskSample(i, T.int(taps), 0).mul(R).toVar();
        const dist = off.length().toVar();
        const s = half.tex.sample(uv.add(off.div(T.screenSize))).toVar();
        const sc = s.a.mul(maxR).toVar();
        const wb = sc.max(0).min(farC).sub(dist).add(1.5).div(2).clamp(0, 1).toVar();
        // Fades in with the radius, otherwise a line appears where the blur begins.
        const wf = sc.negate().sub(dist).add(1.5).div(2).clamp(0, 1).mul(sc.negate().smoothstep(0.4, 2)).toVar();
        // Bright points win a little, that is what makes discs out of highlights.
        const hot = s.rgb.dot(T.vec3(0.3, 0.6, 0.1)).mul(0.08).add(1).min(4);
        bg.addAssign(T.vec4(s.rgb, 1).mul(wb.mul(hot)));
        fg.addAssign(T.vec4(s.rgb, 1).mul(wf));
      });
      const a = fg.a.div(taps).mul(2.2).clamp(0, 1).toVar();
      const back = bg.rgb.div(bg.a);
      const alpha = farC.sub(0.35).div(1.1).clamp(0, 1).max(a);
      out.assign(T.vec4(T.mix(back, fg.rgb.div(fg.a.max(1e-3)), a), alpha));
    });
    return out;
  })()));
  const fill = add(new ScreenPass('Unschärfe glatt', { scale: 0.5 }, () => T.Fn(() => {
    const uv = T.uv();
    const o = T.vec2(1).div(T.screenSize);
    const sum = gather.tex.sample(uv).mul(2).toVar();
    for (const [x, y] of [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]] as const) sum.addAssign(gather.tex.sample(uv.add(o.mul(T.vec2(x, y)))));
    return sum.div(6);
  })()));
  return { half, blurred: fill };
}

/**
 * Glare without a threshold: a pyramid of wide, soft copies that is mixed in by a few percent, as a real lens does.
 * Only light sources and hard highlights carry enough energy to become visible.
 */
export function bloomChain(src: N, add: Add, levels = 5, target: Pick<PassOptions, 'internalFormat'> = {}): N {
  const down: ScreenPass[] = [];
  let input = src;
  for (let l = 0; l < levels; l++) {
    const tex = input;
    down.push(add(new ScreenPass(`Glanz ab ${l}`, { ...target, scale: 1 / 2 ** (l + 2) }, () => T.Fn(() => {
      const uv = T.uv();
      const o = T.vec2(0.5).div(T.screenSize).toVar();
      const sum = T.vec4(0).toVar();
      // 13 taps around the texel in five overlapping boxes; no flicker from small bright features.
      const box = (cx: number, cy: number, r: number, weight: number): void => {
        const acc = T.vec3(0).toVar();
        for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) acc.addAssign(tex.sample(uv.add(o.mul(T.vec2(cx + x * r, cy + y * r)))).rgb);
        acc.divAssign(4);
        const w = l === 0 ? T.float(weight).div(acc.dot(T.vec3(0.3, 0.6, 0.1)).mul(0.5).add(1)) : T.float(weight);
        sum.addAssign(T.vec4(acc.mul(w), w));
      };
      box(0, 0, 0.5, 0.5);
      for (const [x, y] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]] as const) box(x, y, 0.5, 0.125);
      return T.vec4(sum.rgb.div(sum.a), 1);
    })())));
    input = down[l]!.tex;
  }
  let up: N = down[levels - 1]!.tex;
  for (let l = levels - 2; l >= 0; l--) {
    const [low, high] = [up, down[l]!.tex];
    up = add(new ScreenPass(`Glanz auf ${l}`, { ...target, scale: 1 / 2 ** (l + 2) }, () => T.Fn(() => {
      const uv = T.uv();
      const o = T.vec2(1.6).div(T.screenSize).toVar();
      const sum = low.sample(uv).rgb.mul(4).toVar();
      for (const [x, y, w] of [[-1, 0, 2], [1, 0, 2], [0, -1, 2], [0, 1, 2], [-1, -1, 1], [1, -1, 1], [-1, 1, 1], [1, 1, 1]] as const) {
        sum.addAssign(low.sample(uv.add(o.mul(T.vec2(x, y)))).rgb.mul(w));
      }
      return T.vec4(T.mix(high.sample(uv).rgb, sum.div(16), 0.62), 1);
    })())).tex;
  }
  return up;
}
