import * as THREE from 'three/webgpu';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { recurrentDenoise } from 'three/addons/tsl/display/RecurrentDenoiseNode.js';
import { reprojectedBeauty } from 'three/addons/tsl/display/ReprojectedBeautyNode.js';
import { ssr } from 'three/addons/tsl/display/SSRNode.js';
import { taau } from 'three/addons/tsl/display/TAAUNode.js';
import { temporalReproject } from 'three/addons/tsl/display/TemporalReprojectNode.js';
import { compileObject } from './engine-shaders.ts';
import { T } from './engine-tsl.ts';
import type { N } from './engine-tsl.ts';
import type { Environment } from './environment.ts';
import { ScreenPass } from './post-pass.ts';
import { bloomChain, depthOfField, godrays } from './post-effects.ts';
import { filmic } from './post-grade.ts';
import type { QualitySettings } from './quality.ts';

/**
 * Per-frame parameters of the image. They outlive the pipeline, which is rebuilt when the quality changes, and may be
 * animated freely: none of them recompiles anything.
 */
export class Look {
  readonly exposure = T.uniform(1);
  /** From where to where the picture is sharp, metres from the camera. Blur only begins outside. */
  readonly sharp = T.uniform(new THREE.Vector2(1.5, 3.5));
  /** Blur of an object at infinity as a fraction of the image height. 0 = pinhole. */
  readonly aperture = T.uniform(0.004);
  readonly bloom = T.uniform(0.045);
  readonly sharpen = T.uniform(0.35);
  readonly grain = T.uniform(0.014);
  readonly vignette = T.uniform(0.25);
  readonly temperature = T.uniform(0);
  readonly tint = T.uniform(0);
  readonly contrast = T.uniform(1);
  readonly saturation = T.uniform(1);
  readonly lift = T.uniform(new THREE.Vector3());
  readonly rayDensity = T.uniform(0);
  readonly rayColor = T.uniform(new THREE.Color(1, 0.9, 0.7));
  /** 0 → black. For fades between levels. */
  readonly fade = T.uniform(1);
  readonly outlineColor = T.uniform(new THREE.Color(1, 0.8, 0.4));
  readonly outline = T.uniform(0);
  /** The part of the picture that the mask of the outline shows: left, top, width, height, from 0 to 1. */
  readonly outlineBox = T.uniform(new THREE.Vector4(0, 0, 1, 1));
  /** Frame counter for noise that has to change every frame. */
  readonly frame = T.uniform(0);
}

/** What the engine needs from a frame, however it is made. */
export interface Pipeline {
  readonly q: QualitySettings;
  /** Extra factor from the dynamic resolution. */
  dynamic: number;
  /** Internal size / canvas size. */
  readonly scale: number;
  /** Intermediate images for show(). */
  readonly stages: Record<string, unknown>;
  setBaseScale(scale: number): void;
  /** Shadow maps. Call before render(), with up-to-date world matrices. */
  prepare(): void;
  render(): void;
  /** Compiles the material pipelines of everything visible in the scene. The scene may change as soon as this returns. */
  compile(): Promise<void>;
  /** The same for one object only, with `hidden` also for what is not visible in it. */
  compileObject(object: THREE.Object3D, hidden: boolean): Promise<void>;
  /** Draws again what is otherwise drawn once per room. */
  refresh(): void;
  /** What needs the shadow of the room and never changes afterwards. Call once, after the first picture. */
  bake?(): Promise<void>;
  /** Development: shows an intermediate image instead of the final one. null = back to normal. */
  show(stage: string | null): void;
  dispose(): void;
}

/**
 * three keeps copies of render-target textures (history of a pass) for ever: such a copy belongs to no target, and its
 * own dispose() is only heard for ordinary textures.
 */
function destroyCopy(renderer: THREE.WebGPURenderer, t: THREE.Texture): void {
  (renderer as N)._textures?._destroyTexture(t);
}

/** Largest blur radius as a fraction of the image height. */
export const MAX_COC = 0.016;

/** Size of the light shafts relative to the internal resolution. */
const RAYS = 0.375;

/** Applies less screen-space occlusion where the lightmap already contains it. */
class OcclusionNode extends THREE.Node {
  static get type(): string {
    return 'OcclusionNode';
  }
  constructor(private value: N) {
    super('float');
  }
  override isCacheable(): boolean {
    return false;
  }
  override setup(builder: N): N {
    const k = (builder.material?.userData?.aoStrength as number | undefined) ?? 1;
    return k >= 1 ? this.value : T.mix(T.float(1), this.value, k);
  }
}

/**
 * The frame, in order: G-buffer of opaque things → occlusion, soft key-light shadow, reflections (all fed into the
 * materials, so they obey the BRDF and never touch transparent things) → beauty with everything → light shafts →
 * temporal upscaling to canvas size → depth of field, bloom → grading, tone mapping, dithering.
 */
export class PostPipeline implements Pipeline {
  readonly pipeline: THREE.RenderPipeline;
  readonly prePass: N;
  readonly beauty: N;
  /** Extra factor from the dynamic resolution. */
  dynamic = 1;
  private passes: { dispose(): void }[] = [];
  /** three's own effects, with their size relative to the internal resolution. */
  private scaled: { node: N; size: number }[] = [];
  /** Intermediate images for show(). */
  readonly stages: Record<string, N> = {};
  private final: N;
  private ssrTex: N;

  constructor(
    private renderer: THREE.WebGPURenderer, private scene: THREE.Scene, private camera: THREE.PerspectiveCamera, private env: Environment,
    readonly q: QualitySettings, private baseScale: number, look: Look, outlineMask: THREE.Texture,
  ) {
    const key = env.key!;
    const s = (): number => this.scale;
    const add = <P extends { dispose(): void }>(p: P): P => {
      this.passes.push(p);
      return p;
    };

    // --- G-buffer (opaque only) -----------------------------------------------------------------------------------
    const useSsr = q.ssr > 0;
    const pre = T.pass(scene, camera, { samples: 0 });
    pre.name = 'G-Buffer';
    pre.transparent = false;
    pre.setMRT(T.mrt({
      output: T.packNormalToOctahedral(T.normalView),
      velocity: T.vec3(T.velocity, T.velocityViewZ),
      // Also written when nobody reads it: three keeps the shaders of a material when the quality changes, so the
      // layout of this pass has to be the same on every level.
      metalrough: T.vec2(T.metalness, T.roughness),
    }));
    const normalTex = pre.getTexture('output');
    normalTex.format = THREE.RGFormat;
    normalTex.minFilter = normalTex.magFilter = THREE.NearestFilter;
    pre.getTexture('velocity').format = THREE.RGBAFormat;
    const metalRough = pre.getTexture('metalrough');
    metalRough.format = THREE.RGFormat;
    metalRough.type = THREE.UnsignedByteType;
    this.prePass = pre;
    this.scaled.push({ node: pre, size: 1 });
    add(pre);
    const depth = pre.getTextureNode('depth');
    const normalRaw = pre.getTextureNode();
    const decode = (v: N): N => T.unpackOctahedralToNormal(v.rg);
    const normal = T.sample((uv: N) => decode(normalRaw.sample(uv)));
    const projInv = T.uniform(camera.projectionMatrixInverse);
    const world = T.uniform(camera.matrixWorld);
    const view = T.uniform(camera.matrixWorldInverse);
    const proj = T.uniform(camera.projectionMatrix);
    const viewPos = (uv: N): N => T.getViewPosition(uv, depth.sample(uv).r, projInv);
    // Interleaved gradient noise, shifted every frame: neighbouring frames complement each other in the upscaler.
    const noise = (salt: number): N => T.interleavedGradientNoise(T.screenCoordinate.xy.add(look.frame.mul(5.588238).add(salt)));

    // --- ambient occlusion ----------------------------------------------------------------------------------------
    // Half the resolution is enough: the blur below is wider than its pixels.
    let aoTex: N = null;
    const occlusion = (uv: N, z: N): N => {
      const res = T.vec2(T.textureSize(aoTex)).toVar();
      const at = uv.mul(res).sub(0.5).toVar();
      const base = at.floor().toVar();
      const f = at.sub(base).toVar();
      const sum = T.vec2(0).toVar();
      for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
        const tuv = base.add(T.vec2(x + 0.5, y + 0.5)).div(res).toVar();
        const w = (x ? f.x : f.x.oneMinus()).mul(y ? f.y : f.y.oneMinus()).add(0.02)
          .mul(viewPos(tuv).z.sub(z).abs().div(z.abs().mul(0.006)).negate().exp()).add(1e-5);
        sum.addAssign(T.vec2(aoTex.sample(tuv).r, 1).mul(w));
      }
      return sum.x.div(sum.y);
    };
    if (q.aoSamples > 0) {
      const gtao = ao(depth, normal, camera) as N;
      gtao.samples.value = q.aoSamples;
      gtao.radius.value = 0.16;
      gtao.thickness.value = 0.5;
      gtao.distanceExponent.value = 1;
      gtao.scale.value = 1.15;
      gtao.useTemporalFiltering = true;
      this.scaled.push({ node: gtao, size: 0.5 });
      add(gtao);
      aoTex = gtao.getTextureNode();
    }

    // Normal of the real surface, without normal map: of the neighbours on both sides the one on the same surface counts.
    const flat = (uv: N, p: N): N => {
      const px = T.vec2(1).div(T.vec2(depth.size())).toVar();
      const side = (o: N): N => {
        const a = viewPos(uv.add(o)).sub(p).toVar();
        const b = p.sub(viewPos(uv.sub(o))).toVar();
        return a.z.abs().lessThan(b.z.abs()).select(a, b);
      };
      return side(T.vec2(px.x, 0)).cross(side(T.vec2(0, px.y.negate()))).normalize();
    };

    // --- key-light visibility + occlusion, then an edge-aware blur ---------------------------------------------------
    const visRaw = add(new ScreenPass('Sichtbarkeit', { scale: s, type: THREE.UnsignedByteType }, () => T.Fn(() => {
      const uv = T.uv();
      const out = T.vec4(1, 1, 0, 1).toVar();
      const d = depth.sample(uv).r.toVar();
      T.If(d.lessThan(1), () => {
        const p = T.getViewPosition(uv, d, projInv).toVar();
        const wp = world.mul(T.vec4(p, 1)).xyz.toVar();
        // A little more than physics: small parts in soft light have to stand on the table, not hover over it.
        if (aoTex) out.y.assign(occlusion(uv, p.z).pow(1.45));
        const wn = world.mul(T.vec4(flat(uv, p), 0)).xyz.normalize().toVar();
        const l = key.directionTo(wp).toVar();
        const nl = wn.dot(l).toVar();
        T.If(nl.greaterThan(0), () => {
          const vis = key.soft(wp, wn, noise(0).mul(6.2832), q.shadowTaps, Math.max(5, Math.round(q.shadowTaps * 0.6))).toVar();
          const lit = vis.x.toVar();
          if (q.contactSteps > 0) lit.mulAssign(this.contact(p, view.mul(T.vec4(l, 0)).xyz, depth, projInv, proj, noise(31), q.contactSteps));
          out.x.assign(lit);
          // Penumbra radius in pixels / 16
          out.z.assign(vis.y.div(p.z.negate()).mul(proj.element(1).y).mul(0.5).mul(T.screenSize.y).div(16).clamp(0, 1));
        }).Else(() => { out.x.assign(0); });
        if (q.skyTaps > 0) out.y.mulAssign(key.skylight(wp, wn, noise(77).mul(6.2832), q.skyTaps));
      });
      return out;
    })()));
    const blur = (src: ScreenPass, dir: [number, number], name: string): ScreenPass => add(new ScreenPass(name, { scale: s, type: THREE.UnsignedByteType }, () => T.Fn(() => {
      const uv = T.uv();
      const texel = T.vec2(...dir).div(T.screenSize);
      const c = src.tex.sample(uv).toVar();
      const d = depth.sample(uv).r.toVar();
      T.If(d.lessThan(1), () => {
        const p = T.getViewPosition(uv, d, projInv).toVar();
        const n = normal.sample(uv).toVar();
        const sigma = c.z.mul(16 * 0.45).clamp(0.05, 2.5).toVar();
        const sum = T.vec2(c.x, c.y).toVar();
        const wsum = T.vec2(1).toVar();
        const penumbra = c.z.toVar();
        for (const i of [-3, -2, -1, 1, 2, 3]) {
          const tuv = uv.add(texel.mul(i)).toVar();
          const t = src.tex.sample(tuv).toVar();
          const dp = viewPos(tuv).sub(p).toVar();
          const w = n.dot(dp).abs().div(p.z.abs().mul(0.0016).add(0.0004)).negate().exp()
            .mul(n.dot(normal.sample(tuv)).max(0).pow(8)).toVar();
          const wx = w.mul(T.exp(T.float(-i * i).div(sigma.mul(sigma).mul(2))));
          const wy = w.mul(Math.exp(-(i * i) / 8));
          sum.addAssign(T.vec2(t.x.mul(wx), t.y.mul(wy)));
          wsum.addAssign(T.vec2(wx, wy));
          penumbra.assign(penumbra.max(t.z.mul(w)));
        }
        c.assign(T.vec4(sum.div(wsum), penumbra, 1));
      });
      return c;
    })()));
    const vis = blur(blur(visRaw, [1, 0], 'Sichtbarkeit weich 1'), [0, 1], 'Sichtbarkeit weich 2');

    // --- beauty ---------------------------------------------------------------------------------------------------
    const beauty = T.pass(scene, camera, { samples: 0 });
    beauty.name = 'Bild';
    // Opaque materials overwrite the velocity; glass (alpha 1) too; effects output alpha 0 and leave it alone.
    beauty.setMRT(T.mrt({ output: T.output, velocity: T.vec4(T.velocity, T.velocityViewZ, 1) })
      .setBlendMode('velocity', new THREE.BlendMode(THREE.MaterialBlending)));
    this.beauty = beauty;
    this.scaled.push({ node: beauty, size: 1 });
    add(beauty);
    const context: Record<string, N> = {
      shadowMask: vis.tex.sample(T.screenUV).r,
      sceneDepth: depth,
    };
    if (aoTex || q.skyTaps > 0) context['ao'] = new OcclusionNode(vis.tex.sample(T.screenUV).g);
    if (useSsr) {
      this.ssrTex = this.reflections(pre, beauty, normalRaw, decode, q, add);
      context['indirectSpecular'] = this.ssrTex.sample(T.screenUV);
    }
    beauty.contextNode = T.context(context);

    // --- light shafts, focus --------------------------------------------------------------------------------------
    const color = beauty.getTextureNode();
    const beautyDepth = beauty.getTextureNode('depth');
    const rays = q.godraySteps > 0 ? add(godrays(key, depth, camera, env, look, q.godraySteps, () => s() * RAYS)) : null;
    const near = T.uniform(camera.near);
    const far = T.uniform(camera.far);
    const resolveInput = add(new ScreenPass('Licht + Fokus', { scale: s }, () => T.Fn(() => {
      const uv = T.uv();
      const c = color.sample(uv).rgb.min(200).toVar();
      const z = T.perspectiveDepthToViewZ(beautyDepth.sample(uv).r, near, far).negate().toVar();
      if (rays) {
        // Joint bilateral upsampling: only samples from the same depth contribute.
        const texel = T.vec2(1 / RAYS).div(T.screenSize);
        const sum = T.vec4(0).toVar();
        for (const [x, y] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]] as const) {
          const r = rays.tex.sample(uv.add(texel.mul(T.vec2(x, y))));
          const w = r.a.sub(z).abs().div(z.mul(0.03).add(0.01)).negate().exp().add(0.001);
          sum.addAssign(T.vec4(r.rgb.mul(w), w));
        }
        c.addAssign(sum.rgb.div(sum.a));
      }
      const coc = look.aperture.mul(z.sub(z.clamp(look.sharp.x, look.sharp.y))).div(z).div(MAX_COC).clamp(-1, 1);
      return T.vec4(c, coc.mul(0.5).add(0.5));
    })()));

    // --- temporal upscaling ----------------------------------------------------------------------------------------
    let image: N = resolveInput.tex;
    if (q.temporal) {
      const up = taau(resolveInput.tex, beautyDepth, beauty.getTextureNode('velocity'), camera) as N;
      up.depthThreshold = 0.0004;
      up.edgeDepthDiff = 0.0006;
      up.currentFrameWeight = 0.045;
      add(up);
      image = up.getTextureNode();
    }

    // --- lens and film --------------------------------------------------------------------------------------------
    const { half, blurred } = depthOfField(image, q.dof, add);
    const glow = bloomChain(half.tex, add);
    this.pipeline = new THREE.RenderPipeline(renderer as never);
    this.pipeline.outputColorTransform = false;
    this.final = filmic({ image, blurred: blurred?.tex ?? null, glow, look, outlineMask, sharpen: q.temporal });
    this.pipeline.outputNode = this.final;
    const px = T.uv();
    const show = (t: N, f: (v: N) => N = (v) => v.rgb): N => T.vec4(f(t.sample(px)), 1);
    Object.assign(this.stages, {
      normalen: show(normalRaw, (v) => decode(v).mul(0.5).add(0.5)),
      tempo: show(beauty.getTextureNode('velocity'), (v) => T.vec3(v.xy.mul(20).add(0.5), 0.5)),
      schatten: show(vis.tex, (v) => v.rrr), ao: show(vis.tex, (v) => v.ggg), halbschatten: show(vis.tex, (v) => v.bbb),
      bild: show(color, (v) => v.rgb.pow(1 / 2.2)), glanz: show(glow, (v) => v.rgb.pow(1 / 2.2)),
      schaerfe: show(image, (v) => T.vec3(v.a)),
      ...(aoTex ? { aoRoh: show(aoTex, (v) => v.rrr) } : {}),
      ...(rays ? { strahlen: show(rays.tex, (v) => v.rgb.mul(4).pow(1 / 2.2)) } : {}),
      ...(blurred ? { unschaerfe: show(blurred.tex, (v) => T.vec3(v.a)) } : {}),
      ...(context['indirectSpecular'] ? { spiegelung: show(this.ssrTex, (v) => v.rgb.pow(1 / 2.2)), spiegelungAnteil: show(this.ssrTex, (v) => v.aaa) } : {}),
    });
  }

  /** Development: shows an intermediate image (see `stages`) instead of the final one. null = back to normal. */
  show(stage: string | null): void {
    this.pipeline.outputNode = (stage && this.stages[stage]) || this.final;
    this.pipeline.needsUpdate = true;
  }

  get scale(): number {
    return this.baseScale * this.dynamic;
  }

  /** New canvas size: `scale` is internal size / canvas size. */
  setBaseScale(scale: number): void {
    this.baseScale = scale;
  }

  prepare(): void {
    this.env.key!.render(this.renderer, this.scene, this.q.skyTaps > 0);
  }

  render(): void {
    const s = this.scale;
    for (const { node, size } of this.scaled) {
      if (typeof node.setResolutionScale === 'function') node.setResolutionScale(s * size);
      else node.resolutionScale = s * size;
    }
    this.pipeline.render();
  }

  /** Compiles the material pipelines of everything visible in the scene. The scene may change as soon as this returns. */
  async compile(): Promise<void> {
    this.env.key!.warm(this.renderer, this.scene, false);
    const r = this.renderer as unknown as { transparent: boolean };
    const before = r.transparent;
    r.transparent = false; // compileAsync() does not know this setting of the pass
    const pre = this.prePass.compileAsync(this.renderer) as Promise<void>;
    r.transparent = before;
    await Promise.all([pre, this.beauty.compileAsync(this.renderer)]);
  }

  async compileObject(object: THREE.Object3D, hidden: boolean): Promise<void> {
    this.env.key!.warm(this.renderer, object, hidden);
    const r = this.renderer as unknown as { transparent: boolean };
    const before = r.transparent;
    r.transparent = false;
    const pre = compileObject(this.prePass, this.renderer, object, hidden);
    r.transparent = before;
    await Promise.all([pre, compileObject(this.beauty, this.renderer, object, hidden)]);
  }

  refresh(): void {
    this.env.key!.refresh(true);
  }

  dispose(): void {
    this.pipeline.dispose();
    for (const p of this.passes) p.dispose();
    this.passes = [];
    for (const pass of [this.prePass, this.beauty]) {
      for (const t of [...Object.values(pass._textures), ...Object.values(pass._previousTextures)]) destroyCopy(this.renderer, t as THREE.Texture);
    }
  }

  /** Short ray towards the light through the depth buffer: seals the hairline gap between an object and its shadow. */
  private contact(p: N, l: N, depth: N, projInv: N, proj: N, jitter: N, steps: number): N {
    return T.Fn(() => {
      const len = p.z.abs().mul(0.016).clamp(0.008, 0.045).toVar();
      const start = p.add(p.normalize().mul(-0.0006)).toVar();
      const hit = T.float(0).toVar();
      T.Loop({ start: T.int(0), end: T.int(steps), type: 'int', condition: '<' }, ({ i }: { i: N }) => {
        const t = T.float(i).add(jitter).div(steps).toVar();
        const q = start.add(l.mul(len.mul(t))).toVar();
        const uv = T.getScreenPosition(q, proj).toVar();
        const dz = T.getViewPosition(uv, depth.sample(uv).r, projInv).z.sub(q.z).toVar();
        T.If(dz.greaterThan(len.mul(0.02).add(0.0003)).and(dz.lessThan(0.012)), () => {
          hit.assign(t.oneMinus().smoothstep(0, 0.35));
          T.Break();
        });
      });
      return hit.oneMinus();
    })();
  }

  /**
   * Stochastic screen-space reflections at reduced resolution. three's denoiser expects its inputs at the size of the
   * drawing buffer, so the chain works on a small copy of the G-buffer and is told that this size is the canvas.
   */
  private reflections(
    pre: N, beauty: N, normalRaw: N, decode: (v: N) => N, q: QualitySettings, add: <P extends { dispose(): void }>(p: P) => P,
  ): N {
    const { camera, renderer } = this;
    const size = new THREE.Vector2();
    const small = new SmallGBuffer(pre, normalRaw, () => this.scale * q.ssr);
    add(small);
    const asCanvas = (node: N): N => {
      const update = node.updateBefore.bind(node);
      node.updateBefore = (frame: N) => {
        const get = renderer.getDrawingBufferSize;
        get.call(renderer, size);
        const w = Math.max(1, Math.floor(size.x * this.scale * q.ssr));
        const h = Math.max(1, Math.floor(size.y * this.scale * q.ssr));
        // Only for the node's own (first) question: passes that run nested inside it need the real size.
        renderer.getDrawingBufferSize = (t: THREE.Vector2) => {
          renderer.getDrawingBufferSize = get;
          return t.set(w, h);
        };
        try {
          return update(frame);
        } finally {
          renderer.getDrawingBufferSize = get;
        }
      };
      return node;
    };
    const smallNormal = T.sample((uv: N) => decode(small.normal.sample(uv)));
    // What a reflection can show is the last picture, moved to where things are now.
    const last = reprojectedBeauty(beauty, pre) as N;
    const mirrored = add(new ScreenPass('Spiegelbild', { scale: () => this.scale * q.ssr }, () => last.sample(T.uv()))).tex;
    const trace = asCanvas(ssr(mirrored, small.depth, smallNormal as never, {
      camera, stochastic: true, roughnessNode: small.metalRough.g, binaryRefine: true,
    } as never) as N);
    trace.maxDistance.value = 0.9;
    trace.thickness.value = 0.035;
    trace.quality.value = 0.34;
    trace.mirrorBias.value = 0.25;
    trace.maxLuminance.value = 12;
    const hit = trace.getHitDistanceNode();
    // The texture, not the node: otherwise three inserts a copy at the size of the canvas.
    const temporal = asCanvas(temporalReproject(trace.getTextureNode(), small.depth, small.normal, small.velocity, camera, {
      mode: 'specular', accumulate: false, normalDecode: decode, hitDistance: hit,
    } as never) as N);
    temporal.maxFrames.value = 24;
    temporal.clampIntensity.value = 0.35;
    const denoise = asCanvas(recurrentDenoise(temporal, camera, {
      depth: small.depth, normal: smallNormal, raw: trace, hitDistance: hit, metalRoughness: small.metalRough, mode: 'specular', accumulate: true,
    } as never) as N);
    denoise.lumaPhi.value = 0.75;
    denoise.depthPhi.value = 20;
    denoise.normalPhi.value = 0.3;
    denoise.roughnessPhi.value = 100;
    denoise.radius.value = 1.5;
    denoise.alphaPhi.value = 5;
    denoise.strength.value = 0.725;
    denoise.adapt.value = 0.5;
    temporal.setHistoryTexture(denoise);
    for (const n of [trace, temporal, denoise]) add(n);
    // Every change of size replaces the copy of the last normals.
    const step = temporal.updateBefore;
    temporal.updateBefore = (frame: N) => {
      const copy = temporal._previousNormalTexture;
      const out = step(frame);
      if (temporal._previousNormalTexture !== copy) destroyCopy(renderer, copy);
      return out;
    };
    add({ dispose: () => destroyCopy(renderer, temporal._previousNormalTexture) });
    const result = denoise.getTextureNode();

    // Back to full internal size without bleeding across edges.
    const depth = pre.getTextureNode('depth');
    const near = T.uniform(camera.near);
    const far = T.uniform(camera.far);
    const lin = (d: N): N => T.perspectiveDepthToViewZ(d, near, far).negate();
    return add(new ScreenPass('Spiegelung', { scale: () => this.scale }, () => T.Fn(() => {
      const uv = T.uv();
      const z = lin(depth.sample(uv).r).toVar();
      const n = decode(normalRaw.sample(uv)).toVar();
      const res = T.vec2(T.textureSize(small.depth)).toVar();
      const base = uv.mul(res).sub(0.5).floor().toVar();
      const f = uv.mul(res).sub(0.5).fract().toVar();
      const sum = T.vec4(0).toVar();
      const ws = T.float(0).toVar();
      for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
        const tuv = base.add(T.vec2(x + 0.5, y + 0.5)).div(res).toVar();
        const b = (x ? f.x : f.x.oneMinus()).mul(y ? f.y : f.y.oneMinus()).add(0.02);
        const w = b.mul(lin(small.depth.sample(tuv).r).sub(z).abs().div(z.mul(0.006)).negate().exp())
          .mul(decode(small.normal.sample(tuv)).dot(n).max(0).pow(16)).add(1e-5).toVar();
        sum.addAssign(result.sample(tuv).mul(w));
        ws.addAssign(w);
      }
      return sum.div(ws);
    })())).tex;
  }
}

/** Point-sampled reduction of the G-buffer including a real depth texture. */
class SmallGBuffer extends THREE.Node {
  static get type(): string {
    return 'SmallGBuffer';
  }
  private target: THREE.RenderTarget;
  private material = new THREE.NodeMaterial();
  private quad = new THREE.QuadMesh(this.material);
  private size = new THREE.Vector2();
  private state: unknown;
  private built = false;
  readonly depth: N;
  readonly normal: N;
  readonly velocity: N;
  readonly metalRough: N;

  constructor(private pre: N, private normalRaw: N, private scale: () => number) {
    super('vec4');
    this.updateBeforeType = THREE.NodeUpdateType.FRAME;
    const depth = new THREE.DepthTexture(1, 1);
    this.target = new THREE.RenderTarget(1, 1, { count: 3, type: THREE.HalfFloatType, depthTexture: depth, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    const [a, b, c] = this.target.textures as [THREE.Texture, THREE.Texture, THREE.Texture];
    a.name = 'normal';
    a.format = THREE.RGFormat;
    b.name = 'velocity';
    c.name = 'metalrough';
    c.format = THREE.RGFormat;
    c.type = THREE.UnsignedByteType;
    this.depth = T.passTexture(this, depth);
    this.normal = T.passTexture(this, a);
    this.velocity = T.passTexture(this, b);
    this.metalRough = T.passTexture(this, c);
    this.material.name = 'G-Buffer klein';
    this.material.depthTest = true;
    this.material.depthWrite = true;
    this.material.depthFunc = THREE.AlwaysDepth;
  }

  override updateBefore(frame: THREE.NodeFrame): undefined {
    const renderer = frame.renderer as unknown as THREE.WebGPURenderer;
    renderer.getDrawingBufferSize(this.size);
    this.target.setSize(Math.max(1, Math.floor(this.size.x * this.scale())), Math.max(1, Math.floor(this.size.y * this.scale())));
    this.state = THREE.RendererUtils.resetRendererState(renderer as never, this.state as never);
    this.quad.material = this.material;
    this.quad.name = 'G-Buffer klein';
    renderer.setRenderTarget(this.target);
    this.quad.render(renderer as never);
    THREE.RendererUtils.restoreRendererState(renderer as never, this.state as never);
    return undefined;
  }

  override setup(builder: N): N {
    if (!this.built) {
      this.built = true;
      const { pre, normalRaw } = this;
      const uv = T.uv();
      this.material.contextNode = T.context(builder.getSharedContext());
      this.material.fragmentNode = T.outputStruct(
        T.vec4(normalRaw.sample(uv).rg, 0, 1), pre.getTextureNode('velocity').sample(uv), T.vec4(pre.getTextureNode('metalrough').sample(uv).rg, 0, 1),
      );
      this.material.depthNode = pre.getTextureNode('depth').sample(uv).r;
      this.material.needsUpdate = true;
    }
    return this.normal;
  }

  override dispose(): void {
    super.dispose();
    this.target.dispose();
    this.material.dispose();
  }
}
