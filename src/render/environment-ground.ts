import * as THREE from 'three/webgpu';
import { settled } from './engine-device.ts';
import { drawComplete } from './engine-shaders.ts';
import { T } from './engine-tsl.ts';
import type { N } from './engine-tsl.ts';

import { Squares, TABLE as AREA } from './environment-moved.ts';
import type { KeyShadow, Moved } from './environment-shadow.ts';

const WIDTH = 1536;
const HEIGHT = Math.round((WIDTH * AREA.y) / AREA.x);
const CAMERA = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

/** The mask is looked up in the material, so that materials with different lightmaps can share a shader. */
type Masked = THREE.MeshStandardMaterial & { sunMask?: THREE.Texture };

/**
 * Rectangles that together cover some squares of the table, as triangles for a whole target. Fill it only once per frame:
 * the second time, everything drawn so far would have to be sent first (engine-submit.ts).
 */
class Cover extends THREE.BufferGeometry {
  private n = 0;
  private corners = new THREE.BufferAttribute(new Float32Array(MOST * 12), 3);
  private uvs = new THREE.BufferAttribute(new Float32Array(MOST * 8), 2);

  constructor() {
    super();
    const index = new Uint16Array(MOST * 6);
    for (let i = 0; i < MOST; i++) index.set([0, 2, 1, 1, 2, 3].map((k) => i * 4 + k), i * 6);
    this.setIndex(new THREE.BufferAttribute(index, 1)).setAttribute('position', this.corners).setAttribute('uv', this.uvs);
  }

  /** @param wide texels of the large target that each rectangle is larger on every side */
  set(squares: Squares, wide: number): this {
    this.n = 0;
    const [du, dv] = [wide / WIDTH, wide / HEIGHT];
    squares.rects((u0, v0, u1, v1) => {
      if (this.n === MOST) return;
      let k = this.n++ * 4;
      for (const v of [v0 - dv, v1 + dv]) for (const u of [u0 - du, u1 + du]) {
        this.corners.setXYZ(k, u * 2 - 1, 1 - v * 2, 0);
        this.uvs.setXY(k++, u, v);
      }
    });
    for (const a of [this.corners, this.uvs]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.n * 4 * a.itemSize);
      a.needsUpdate = true;
    }
    this.setDrawRange(0, this.n * 6);
    return this;
  }
}
/** Every other square is the worst that can happen. */
const MOST = 340;
const ALL = new Squares().fill();

/** A program that fills one target, or parts of it, outside of three's pass graph. */
class Quad {
  readonly material = new THREE.NodeMaterial();
  private mesh = new THREE.Mesh(undefined, this.material);
  private state: unknown;

  constructor(name: string, readonly target: THREE.RenderTarget, fragment: N) {
    this.material.name = this.mesh.name = target.texture.name = name;
    this.material.fragmentNode = fragment;
    this.material.depthTest = this.material.depthWrite = false;
    (this.material as N).vertexNode = T.vec4(T.positionGeometry.xy, 0, 1);
    this.mesh.frustumCulled = false;
  }

  /** @param keep leaves the rest as it is; otherwise the rest is lost */
  draw(renderer: THREE.WebGPURenderer, cover: Cover, keep = false): void {
    this.state = THREE.RendererUtils.resetRendererState(renderer as never, this.state as never);
    renderer.autoClear = !keep;
    renderer.setRenderTarget(this.target);
    this.mesh.geometry = cover;
    renderer.render(this.mesh as never, CAMERA);
    THREE.RendererUtils.restoreRendererState(renderer as never, this.state as never);
  }

  dispose(): void {
    this.target.dispose();
    this.material.dispose();
  }
}

/**
 * Light and shadow for the forward renderer of the tablet. Everything expensive happens once per room or only when
 * something moves, and in textures that lie on the table top, so it neither flickers nor depends on the camera:
 *
 * - `room`: soft visibility of the key light past window frames and lamp shades, as if on the table. Any point above
 *   the table looks it up where its light ray would have hit the table.
 * - `now`: soft shadow of the moving parts (r) and how much ambient light they leave (g), on the table top.
 * - a mask for every lightmap, in the lightmap's UVs, for the sun on walls, floor and furniture.
 */
export class TableShadow {
  private room: Quad;
  private raw: Quad;
  private sky: Quad;
  private blurX: Quad;
  private blurY: Quad;
  private masks = new Map<THREE.Texture, THREE.RenderTarget>();
  private roomDone = false;

  constructor(private key: KeyShadow, taps: number, skyTaps: number) {
    const height = HEIGHT;
    const target = (w: number, h: number, format: THREE.PixelFormat): THREE.RenderTarget =>
      new THREE.RenderTarget(w, h, { type: THREE.UnsignedByteType, format, depthBuffer: false });
    const half = (): THREE.RenderTarget => target(WIDTH / 2, Math.floor(height / 2), THREE.RedFormat);
    const at = T.vec3(T.uv().x.sub(0.5).mul(AREA.x), 0, T.uv().y.sub(0.5).mul(AREA.y));
    const up = T.vec3(0, 1, 0);
    const noise = (k: number): N => T.interleavedGradientNoise(T.screenCoordinate.xy.add(k)).mul(6.2832);
    this.room = new Quad('Tischschatten Raum', half(), T.vec4(key.roomSoft(at, up, T.float(0), 96, 48)));
    // Nothing under the table casts a shadow on it, so the maps may be asked for a point a little further along the
    // light. Without that the usual safety margins leave a bright ring around everything that touches the wood.
    const behind = (towards: N): N => at.sub(towards.mul(0.008));
    this.raw = new Quad('Tischschatten', target(WIDTH, height, THREE.RGFormat), T.Fn(() => {
      const sun = key.partsSoft(behind(key.directionTo(at)), up, noise(0), taps, Math.max(6, Math.round(taps * 0.7))).toVar();
      // Blur radius in texels / 16, for the two passes below
      return T.vec4(sun.x, sun.y.mul(WIDTH / AREA.x / 16).clamp(0, 1), 0, 1);
    })());
    // The shade of the sky has no edges, so a quarter of the texels will do.
    this.sky = new Quad('Tischschatten Himmel', half(), T.vec4(key.skylight(behind(key.skyDirection), up, noise(77), skyTaps)));
    const blur = (src: THREE.Texture, dx: number, dy: number, name: string): Quad => new Quad(name, target(WIDTH, height, THREE.RGFormat), T.Fn(() => {
      const uv = T.uv();
      const c = T.texture(src, uv).toVar();
      const sigma = c.y.mul(16 * 0.5).clamp(0.35, 3).toVar();
      const sum = T.vec2(c.xy).toVar();
      const w = T.float(1).toVar();
      for (const i of [-4, -2.5, -1, 1, 2.5, 4]) {
        const s = T.texture(src, uv.add(T.vec2((dx * i) / WIDTH, (dy * i) / height))).toVar();
        const k = T.exp(T.float(-i * i).div(sigma.mul(sigma).mul(2))).toVar();
        sum.addAssign(s.xy.mul(k));
        w.addAssign(k);
      }
      // Each lookup averages four texels; together they cover the noise pattern twice.
      const sky = T.float(0).toVar();
      if (dy) for (const [x, y] of [[-3, -1], [1, -3], [3, 1], [-1, 3]] as const) sky.addAssign(T.texture(this.sky.target.texture, uv.add(T.vec2(x / WIDTH, y / height))).r);
      return T.vec4(sum.x.div(w), dy ? sky.div(4) : sum.y.div(w), 0, 1);
    })());
    this.blurX = blur(this.raw.target.texture, 1, 0, 'Tischschatten weich 1');
    this.blurY = blur(this.blurX.target.texture, 0, 1, 'Tischschatten weich 2');
  }

  /** Draws everything again, also what belongs to the room, except the masks. */
  refresh(): void {
    this.roomDone = false;
  }

  /** Call once per frame after the shadow maps, with what has changed in them. */
  update(renderer: THREE.WebGPURenderer, moved: Moved): void {
    const { exact, wide, soft } = this;
    if (!this.roomDone) {
      this.roomDone = true;
      this.room.draw(renderer, exact.set(ALL, 0));
      moved = { key: ALL, sky: ALL };
    }
    if (moved.sky && !moved.sky.empty) this.sky.draw(renderer, soft.set(moved.sky, 0), true);
    const { squares } = this;
    squares.clear();
    for (const s of [moved.key, moved.sky]) if (s) squares.add(s);
    if (squares.empty) return;
    // The two blurs read a few texels beyond the edge. What they read is only there for the moment.
    this.raw.draw(renderer, wide.set(squares, 6));
    this.blurX.draw(renderer, wide);
    this.blurY.draw(renderer, exact.set(squares, 0), true);
  }
  private squares = new Squares();
  private exact = new Cover();
  private wide = new Cover();
  private soft = new Cover();

  /** TSL visibility of the key light for a material. */
  sun(key: KeyShadow, material: THREE.Material): N {
    const { room, aoStrength } = material.userData as { room?: boolean; aoStrength?: number };
    const p = T.positionWorld;
    if (!room) {
      const past = T.texture(this.room.target.texture, this.uv(key.toTable(p))).level(0).r;
      return past.mul(key.partsFixed(p, T.normalWorldGeometry));
    }
    const sun = (material as Masked).sunMask ? T.materialReference('sunMask', 'texture').r : key.roomHard(p);
    return aoStrength === 1 ? sun.mul(this.parts().r) : sun;
  }

  /** TSL factor for ambient light. */
  ambient(key: KeyShadow, material: THREE.Material): N {
    const { room, aoStrength } = material.userData as { room?: boolean; aoStrength?: number };
    if (room) return aoStrength === 1 ? this.parts().g : T.float(1);
    const p = T.positionWorld;
    const n = T.normalWorldGeometry;
    // Close to the table a part stands in its own and its neighbours' shade, most of all where it touches the wood.
    const near = p.y.max(0).div(-0.035).exp().toVar();
    const shade = T.mix(T.float(1), this.parts().g, near.mul(0.7));
    const touch = p.y.max(0).div(-0.008).exp().mul(n.y.max(0).oneMinus()).mul(0.45).oneMinus();
    const below = n.y.negate().max(0).mul(0.45).oneMinus();
    return shade.mul(touch).mul(below).mul(key.skyFixed(p, n));
  }

  private uv(xz: N): N {
    return xz.div(T.vec2(AREA.x, AREA.y)).add(0.5);
  }

  /** The dynamic texture at the fragment; neutral beyond the table and below its top, where the shelves are. */
  private parts(): N {
    const p = T.positionWorld;
    const uv = this.uv(p.xz).toVar();
    const inside = uv.sub(0.5).abs();
    const top = p.y.smoothstep(-0.06, -0.02);
    return T.mix(T.vec4(1), T.texture(this.blurY.target.texture, uv).level(0), inside.x.max(inside.y).lessThan(0.5).select(top, 0));
  }

  get debug(): THREE.Texture {
    return this.blurY.target.texture;
  }

  /** Reserves the masks; has to happen before the first material is built, because they become part of the shaders. */
  reserve(room: THREE.Object3D): void {
    room.traverse((o) => {
      const m = (o as THREE.Mesh).isMesh ? ((o as THREE.Mesh).material as Masked) : null;
      const lm = m?.lightMap;
      if (!m || !lm) return;
      let t = this.masks.get(lm);
      if (!t) {
        const { width, height } = lm.image as { width: number; height: number };
        const k = Math.min(1, 1024 / Math.max(width, height));
        t = new THREE.RenderTarget(Math.round(width * k), Math.round(height * k), { type: THREE.UnsignedByteType, format: THREE.RedFormat, depthBuffer: false });
        t.texture.name = 'Sonnenmaske';
        t.texture.channel = 1;
        this.masks.set(lm, t);
      }
      m.sunMask = t.texture;
    });
  }

  /**
   * Draws the room flattened out into its lightmap layout and stores for every texel how much sun it gets. Once per room, as
   * soon as its shadow map is there. One map after the other, see settled().
   */
  async bakeMasks(renderer: THREE.WebGPURenderer, room: THREE.Object3D): Promise<void> {
    const m = new THREE.NodeMaterial();
    m.name = 'Sonnenmaske';
    m.side = THREE.DoubleSide;
    m.depthTest = m.depthWrite = false;
    m.blending = THREE.NoBlending;
    const shift = T.uniform(new THREE.Vector2());
    const uv = T.uv(1);
    const n = T.normalWorldGeometry;
    (m as N).vertexNode = T.vec4(uv.x.mul(2).sub(1).add(shift.x), uv.y.mul(-2).add(1).add(shift.y), 0, 1);
    m.fragmentNode = T.vec4(this.key.roomSoft(T.positionWorld, n, T.float(0), 48, 24));
    const scene = new THREE.Scene();
    scene.matrixWorldAutoUpdate = false;
    const byMap = new Map<THREE.Texture, THREE.Mesh[]>();
    room.traverse((o) => {
      const mesh = o as THREE.Mesh;
      const lm = mesh.isMesh ? (mesh.material as THREE.MeshStandardMaterial).lightMap : null;
      if (!lm || !mesh.geometry.attributes['uv1']) return;
      const copy = new THREE.Mesh(mesh.geometry, m);
      copy.matrixAutoUpdate = false;
      copy.matrix.copy(mesh.matrixWorld);
      copy.matrixWorld.copy(mesh.matrixWorld);
      copy.frustumCulled = false;
      byMap.set(lm, [...(byMap.get(lm) ?? []), copy]);
    });
    const camera = new THREE.OrthographicCamera();
    const bake = (meshes: THREE.Mesh[], target: THREE.RenderTarget): void => {
      const state = THREE.RendererUtils.resetRendererState(renderer as never, {} as never);
      scene.clear();
      if (meshes.length) scene.add(...meshes);
      renderer.setRenderTarget(target);
      // Shifted copies first: they fill the texels around every chart that the bilinear filter also reads.
      const { width, height } = target;
      for (const [x, y] of [[-2, 0], [2, 0], [0, -2], [0, 2], [-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]] as const) {
        (shift.value as THREE.Vector2).set((2 * x) / width, (2 * y) / height);
        renderer.render(scene, camera);
        renderer.autoClear = false;
      }
      THREE.RendererUtils.restoreRendererState(renderer as never, state);
    };
    for (const [lm, target] of [...this.masks]) {
      if (this.masks.get(lm) !== target) break; // the room is gone again
      await drawComplete(renderer, () => bake(byMap.get(lm) ?? [], target));
      await settled(renderer);
    }
    scene.clear();
    m.dispose();
  }

  dispose(): void {
    for (const q of [this.room, this.raw, this.sky, this.blurX, this.blurY]) q.dispose();
    this.exact.dispose();
    this.wide.dispose();
    this.soft.dispose();
    for (const t of this.masks.values()) t.dispose();
    this.masks.clear();
  }
}

/** Occlusion of the ambient light in the forward pass, as the `ao` of the render context. */
export class TableAmbientNode extends THREE.Node {
  static get type(): string {
    return 'TableAmbientNode';
  }
  constructor(private table: TableShadow, private key: KeyShadow) {
    super('float');
  }
  override isCacheable(): boolean {
    return false;
  }
  override setup(builder: N): N {
    return this.table.ambient(this.key, builder.material);
  }
}
