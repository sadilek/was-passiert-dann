import * as THREE from 'three/webgpu';
import { compileObject } from './engine-shaders.ts';
import { T } from './engine-tsl.ts';
import type { N } from './engine-tsl.ts';
import type { Environment } from './environment.ts';
import { TableAmbientNode, TableShadow } from './environment-ground.ts';
import { bloomChain } from './post-effects.ts';
import { filmic } from './post-grade.ts';
import type { Look, Pipeline } from './post.ts';
import type { QualitySettings } from './quality.ts';

/**
 * The frame on the tablet: shadow maps and table textures (only if something has moved) → one forward pass with 4×
 * multisampling, whose samples and depth never leave the tile memory → glare → grading. No depth buffer, no motion
 * vectors, no history: nothing can ghost, and nothing has to be loaded back into the tiles.
 */
export class ForwardPipeline implements Pipeline {
  dynamic = 1;
  readonly stages: Record<string, N>;
  private pipeline: THREE.RenderPipeline;
  private beauty: N;
  private table: TableShadow;
  private final: N;
  private passes: { dispose(): void }[] = [];

  constructor(
    private renderer: THREE.WebGPURenderer, private scene: THREE.Scene, camera: THREE.PerspectiveCamera, private env: Environment,
    readonly q: QualitySettings, private baseScale: number, look: Look, outlineMask: THREE.Texture,
  ) {
    const key = env.key!;
    this.table = new TableShadow(key, q.shadowTaps, q.skyTaps);
    this.table.reserve(env.room);
    // Half the memory and bandwidth of half floats. Not as THREE.RGBFormat: shaders would then have no alpha to blend with.
    const small = renderer.hasFeature('rg11b10ufloat-renderable') ? { internalFormat: 'rg11b10ufloat' as const } : {};
    const beauty = T.pass(scene, camera, { samples: 4, ...small });
    beauty.name = 'Bild';
    beauty.renderTarget.storeMultisampledColorBuffer = false;
    beauty.renderTarget.storeMultisampledDepthBuffer = false;
    beauty.contextNode = T.context({ tableShadow: this.table, ao: new TableAmbientNode(this.table, key) });
    this.beauty = beauty;
    this.mirrored(small);
    this.passes.push(beauty);
    const image = beauty.getTextureNode();
    const glow = bloomChain(image, (p) => {
      this.passes.push(p);
      return p;
    }, 4, small);
    this.pipeline = new THREE.RenderPipeline(renderer as never);
    this.pipeline.outputColorTransform = false;
    this.final = filmic({ image, blurred: null, glow, look, outlineMask, sharpen: true });
    this.pipeline.outputNode = this.final;
    const px = T.uv();
    const now = T.texture(this.table.debug, px);
    this.stages = {
      schatten: T.vec4(now.rrr, 1), ao: T.vec4(now.ggg, 1),
      bild: T.vec4(image.sample(px).rgb.pow(1 / 2.2), 1), glanz: T.vec4(glow.sample(px).rgb.pow(1 / 2.2), 1),
    };
  }

  /** Mirrors (views/spiegel.ts) need mipmaps of this format, and three makes the program for that only with the first one. */
  private mirrored(format: object): void {
    const { renderer } = this;
    const t = new THREE.RenderTarget(2, 2, { type: THREE.HalfFloatType, ...format, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    renderer.initRenderTarget(t);
    (renderer.backend as N).generateMipmaps(t.texture);
    t.dispose();
  }

  show(stage: string | null): void {
    this.pipeline.outputNode = (stage && this.stages[stage]) || this.final;
    this.pipeline.needsUpdate = true;
  }

  get scale(): number {
    return this.baseScale * this.dynamic;
  }

  setBaseScale(scale: number): void {
    this.baseScale = scale;
  }

  prepare(): void {
    const moved = this.env.key!.render(this.renderer, this.scene, this.q.skyTaps > 0, true);
    this.table.update(this.renderer, moved);
    if (moved.key) this.scene.userData['moved'] = (this.renderer as N)._nodes.nodeFrame.frameId; // for the mirrors
  }

  render(): void {
    this.beauty.setResolutionScale(this.scale);
    this.pipeline.render();
  }

  async compile(): Promise<void> {
    this.env.key!.warm(this.renderer, this.scene, false);
    await this.beauty.compileAsync(this.renderer);
  }

  async compileObject(object: THREE.Object3D, hidden: boolean): Promise<void> {
    this.env.key!.warm(this.renderer, object, hidden);
    await compileObject(this.beauty, this.renderer, object, hidden);
  }

  refresh(): void {
    this.env.key!.refresh(true);
    this.table.refresh();
  }

  bake(): Promise<void> {
    return this.table.bakeMasks(this.renderer, this.env.room);
  }

  dispose(): void {
    this.pipeline.dispose();
    for (const p of this.passes) p.dispose();
    this.table.dispose();
  }
}
