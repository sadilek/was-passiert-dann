import * as THREE from 'three/webgpu';
import { datei } from '../game/geraet.ts';
import { T } from './engine-tsl.ts';
import type { N } from './engine-tsl.ts';
import type { Look } from './post.ts';

const LUMA = [0.2126, 0.7152, 0.0722] as const;

const N_LUT = 40;
const LO = -10;
const HI = 6.5;
let lut: THREE.Data3DTexture | null = null;

/** Loads the tone curve. Has to be done before the first pipeline is built. */
export async function loadToneCurve(): Promise<void> {
  if (lut) return;
  const r = await fetch(import.meta.env.BASE_URL + datei('textures/agx.bin'));
  if (!r.ok) throw new Error('public/textures/agx.bin fehlt (pipeline/agx_lut.py)');
  const src = new Uint16Array(await r.arrayBuffer());
  const data = new Uint16Array(N_LUT ** 3 * 4);
  for (let i = 0; i < N_LUT ** 3; i++) {
    for (let c = 0; c < 3; c++) data[i * 4 + c] = THREE.DataUtils.toHalfFloat(src[i * 3 + c]! / 65535);
    data[i * 4 + 3] = THREE.DataUtils.toHalfFloat(1);
  }
  lut = new THREE.Data3DTexture(data, N_LUT, N_LUT, N_LUT);
  lut.name = 'AgX';
  lut.format = THREE.RGBAFormat;
  lut.type = THREE.HalfFloatType;
  lut.minFilter = lut.magFilter = THREE.LinearFilter;
  lut.unpackAlignment = 1;
  lut.needsUpdate = true;
}

/**
 * Scene light → display values: contrast around middle grey and saturation, then Blender's AgX as a table, so that the
 * game looks like the previews the rooms are built with. three's own AgX is an approximation: paler and brighter.
 */
export function develop(color: N, contrast: N, saturation: N, lift: N): N {
  const luma = color.dot(T.vec3(...LUMA));
  const c = T.mix(T.vec3(luma), color, saturation).max(1e-6).div(0.18).log2().mul(contrast);
  const at = c.sub(LO).div(HI - LO).clamp(0, 1).mul((N_LUT - 1) / N_LUT).add(0.5 / N_LUT);
  const o = T.texture3D(lut, at).level(0).rgb;
  return o.add(lift.mul(o.oneMinus()));
}

export interface FilmicInputs {
  image: N;
  blurred: N | null;
  glow: N;
  look: Look;
  outlineMask: THREE.Texture;
  sharpen: boolean;
}

/** Last pass at canvas size: sharpening, depth of field, glare, grading, tone curve, outline, grain, dithering. */
export function filmic({ image, blurred, glow, look, outlineMask, sharpen }: FilmicInputs): N {
  return T.Fn(() => {
    const uv = T.uv();
    const px = T.vec2(1).div(T.screenSize).toVar();
    const centre = image.sample(uv).rgb.toVar();

    if (sharpen) {
      // Contrast-adaptive sharpening on range-compressed colour; strength falls where contrast is already high.
      const squash = (c: N): N => c.div(c.r.max(c.g).max(c.b).add(1));
      const a = squash(image.sample(uv.add(px.mul(T.vec2(0, -1)))).rgb).toVar();
      const b = squash(image.sample(uv.add(px.mul(T.vec2(-1, 0)))).rgb).toVar();
      const c = squash(centre).toVar();
      const d = squash(image.sample(uv.add(px.mul(T.vec2(1, 0)))).rgb).toVar();
      const e = squash(image.sample(uv.add(px.mul(T.vec2(0, 1)))).rgb).toVar();
      const lo = a.min(b).min(c).min(d.min(e)).toVar();
      const hi = a.max(b).max(c).max(d.max(e)).toVar();
      const amp = lo.min(hi.oneMinus()).div(hi.max(1e-4)).clamp(0, 1).sqrt();
      const w = amp.mul(look.sharpen).mul(-0.2).toVar();
      const s = a.add(b).add(d).add(e).mul(w).add(c).div(w.mul(4).add(1)).clamp(lo, hi).toVar();
      centre.assign(s.div(s.r.max(s.g).max(s.b).oneMinus().max(0.004)));
    }

    const c = centre;
    if (blurred) {
      const dof = blurred.sample(uv).toVar();
      c.assign(T.mix(c, dof.rgb, dof.a.smoothstep(0.02, 0.85)));
    }
    c.assign(T.mix(c, glow.sample(uv).rgb, look.bloom));

    // Lens falloff, exposure, white balance
    const q = uv.sub(0.5).mul(T.vec2(T.screenSize.x.div(T.screenSize.y).min(1.6), 1)).toVar();
    const falloff = q.dot(q).mul(look.vignette).mul(1.6).add(1);
    c.mulAssign(look.exposure.mul(look.fade).div(falloff.mul(falloff)));
    c.mulAssign(T.vec3(look.temperature.mul(0.32).add(1), look.tint.mul(-0.2).add(1), look.temperature.mul(-0.38).add(1)));

    const o = develop(c, look.contrast, look.saturation, look.lift).toVar();

    // Outline of the hovered or selected part: a constant width in screen space, brighter than the scene, never bloomed. Only
    // where the mask is, a small square around the part: thirteen lookups for every pixel would be felt on a tablet.
    const at = uv.sub(look.outlineBox.xy).div(look.outlineBox.zw).toVar();
    const beside = at.sub(0.5).abs();
    T.If(look.outline.greaterThan(0).and(beside.x.max(beside.y).lessThan(0.5)), () => {
      const m = T.texture(outlineMask, at).level(0).r.toVar();
      const ring = T.float(0).toVar();
      const r = px.div(look.outlineBox.zw).mul(T.screenSize.y.div(1080).mul(2.1).max(1.4)).toVar();
      for (let i = 0; i < 12; i++) {
        const t = (i / 12) * Math.PI * 2;
        ring.assign(ring.max(T.texture(outlineMask, at.add(r.mul(T.vec2(Math.cos(t), Math.sin(t))))).level(0).r));
      }
      const edge = ring.sub(m).clamp(0, 1).toVar();
      o.assign(T.mix(o, look.outlineColor, edge.mul(look.outline).mul(0.92)));
      o.assign(T.mix(o, look.outlineColor, m.mul(look.outline).mul(0.05)));
    });

    // Fine grain in the midtones, then triangular dithering of one 8-bit step against banding.
    const seed = uv.add(look.frame.mul(0.0137).fract());
    const n1 = T.rand(seed);
    const n2 = T.rand(seed.add(0.371));
    const tri = n1.add(n2).sub(1).toVar();
    const l = o.dot(T.vec3(...LUMA)).toVar();
    o.addAssign(tri.mul(look.grain).mul(l.mul(l.oneMinus()).mul(3).add(0.25)));
    o.addAssign(tri.div(255));
    return T.vec4(o, 1);
  })();
}
