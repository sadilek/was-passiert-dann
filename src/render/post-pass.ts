import * as THREE from 'three/webgpu';
import { T } from './engine-tsl.ts';
import type { N } from './engine-tsl.ts';

const quad = new THREE.QuadMesh(new THREE.NodeMaterial());
const size = new THREE.Vector2();

export interface PassOptions {
  /** Size relative to the canvas; a function is read every frame. */
  scale?: number | (() => number);
  type?: THREE.TextureDataType;
  format?: THREE.PixelFormat;
  /** WebGPU format, instead of the one that follows from type and format. */
  internalFormat?: string;
  filter?: THREE.MagnificationTextureFilter;
  /** Skips rendering while it returns false; the texture then keeps its last content. */
  when?: () => boolean;
}

/**
 * One full-screen pass with its own target. Use `.tex` as input of other passes: three's node graph then renders the
 * passes in dependency order, once per frame.
 */
export class ScreenPass extends THREE.Node {
  static get type(): string {
    return 'ScreenPass';
  }
  readonly renderTarget: THREE.RenderTarget;
  readonly material = new THREE.NodeMaterial();
  readonly tex: N;
  private built = false;
  /** Per pass, because passes nest: drawing one triggers the passes it reads from. */
  private state: unknown;

  constructor(private label: string, private opt: PassOptions, private fragment: () => N) {
    super('vec4');
    this.updateBeforeType = THREE.NodeUpdateType.FRAME;
    this.renderTarget = new THREE.RenderTarget(1, 1, {
      depthBuffer: false, type: opt.type ?? THREE.HalfFloatType, format: opt.format ?? THREE.RGBAFormat, internalFormat: (opt.internalFormat ?? null) as null,
      minFilter: opt.filter ?? THREE.LinearFilter, magFilter: opt.filter ?? THREE.LinearFilter,
    });
    this.renderTarget.texture.name = label;
    this.material.name = label;
    this.tex = T.passTexture(this, this.renderTarget.texture);
  }

  override updateBefore(frame: THREE.NodeFrame): undefined {
    if (this.opt.when && !this.opt.when()) return undefined;
    const renderer = frame.renderer as unknown as THREE.WebGPURenderer;
    renderer.getDrawingBufferSize(size);
    const s = typeof this.opt.scale === 'function' ? this.opt.scale() : (this.opt.scale ?? 1);
    // Same rounding as PassNode so that passes at the same scale match texel for texel.
    this.renderTarget.setSize(Math.max(1, Math.floor(size.width * s)), Math.max(1, Math.floor(size.height * s)));
    this.state = THREE.RendererUtils.resetRendererState(renderer as never, this.state as never);
    quad.material = this.material;
    quad.name = this.label;
    renderer.setRenderTarget(this.renderTarget);
    quad.render(renderer as never);
    THREE.RendererUtils.restoreRendererState(renderer as never, this.state as never);
    return undefined;
  }

  override setup(builder: N): N {
    if (!this.built) {
      this.built = true;
      this.material.contextNode = T.context(builder.getSharedContext());
      this.material.fragmentNode = this.fragment();
      this.material.needsUpdate = true;
    }
    return this.tex;
  }

  override dispose(): void {
    super.dispose();
    this.renderTarget.dispose();
    this.material.dispose();
  }
}
