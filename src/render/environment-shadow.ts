import * as THREE from 'three/webgpu';
import { exposed } from './engine-shaders.ts';
import { T } from './engine-tsl.ts';
import type { N } from './engine-tsl.ts';
import { ROOM_LAYER, Squares, Watch } from './environment-moved.ts';

export { ROOM_LAYER } from './environment-moved.ts';

export interface KeyLightConfig {
  type: 'directional' | 'spot';
  direction: [number, number, number];
  color: [number, number, number];
  intensity: number;
  /** Directional: half angle of the sun in degrees. */
  angularRadius?: number;
  /** Spot: world position, full cone angle in degrees and radius of the glowing surface in metres. */
  position?: [number, number, number];
  angle?: number;
  radius?: number;
}

/** One depth map plus the uniforms that describe its projection. */
class Layer {
  readonly target: THREE.RenderTarget;
  readonly depth: THREE.DepthTexture;
  camera: THREE.OrthographicCamera | THREE.PerspectiveCamera = new THREE.OrthographicCamera();
  readonly matrix = T.uniform(new THREE.Matrix4());
  readonly near = T.uniform(0.1);
  readonly far = T.uniform(10);
  /** Directional: width/height of the frustum in metres. Spot: 2·tan(fov/2). */
  readonly extent = T.uniform(new THREE.Vector2(1, 1));
  readonly size = T.uniform(1024);
  /** Axes of the light camera in world space. */
  readonly right = T.uniform(new THREE.Vector3(1, 0, 0));
  readonly up = T.uniform(new THREE.Vector3(0, 1, 0));
  readonly back = T.uniform(new THREE.Vector3(0, 0, 1));

  constructor(name: string) {
    this.depth = new THREE.DepthTexture(1, 1);
    this.depth.name = name;
    this.depth.compareFunction = THREE.LessEqualCompare;
    this.depth.minFilter = this.depth.magFilter = THREE.LinearFilter;
    this.target = new THREE.RenderTarget(1, 1, { count: 0, depthTexture: this.depth } as never);
  }

  resize(size: number): void {
    this.target.setSize(size, size);
    this.size.value = size;
  }

  /** Copies the camera into the uniforms; the matrix maps world space to (u, v-down, depth 0…1). */
  commit(coordinateSystem: THREE.CoordinateSystem): void {
    const c = this.camera;
    c.coordinateSystem = coordinateSystem;
    c.updateProjectionMatrix();
    c.updateMatrixWorld(true);
    const webgpu = coordinateSystem === THREE.WebGPUCoordinateSystem;
    (this.matrix.value as THREE.Matrix4)
      .set(0.5, 0, 0, 0.5, 0, -0.5, 0, 0.5, 0, 0, webgpu ? 1 : 0.5, webgpu ? 0 : 0.5, 0, 0, 0, 1)
      .multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    c.matrixWorld.extractBasis(this.right.value as THREE.Vector3, this.up.value as THREE.Vector3, this.back.value as THREE.Vector3);
    this.near.value = c.near;
    this.far.value = c.far;
    if (c instanceof THREE.OrthographicCamera) (this.extent.value as THREE.Vector2).set(c.right - c.left, c.top - c.bottom);
    else {
      const t = 2 * Math.tan(THREE.MathUtils.degToRad(c.fov / 2));
      (this.extent.value as THREE.Vector2).set(t, t);
    }
  }

  dispose(): void {
    this.target.dispose();
    this.depth.dispose();
  }
}

/**
 * Shadows of the key light. Two maps: the room (rendered once per world, covers everything) and the moving parts
 * (every frame, wrapped tightly around the build volume, well under a millimetre per texel). Penumbrae widen with the
 * distance to the blocker, like those of a real sun or lamp.
 */
export class KeyShadow {
  readonly light: THREE.DirectionalLight | THREE.SpotLight;
  readonly spot: boolean;
  private room = new Layer('Schatten Raum');
  private parts = new Layer('Schatten Teile');
  /** Seen from where most of the ambient light comes from. */
  private sky = new Layer('Himmelsschatten');
  private readonly skySoftness = T.uniform(0.38);
  private readonly skyAmount = T.uniform(0);
  /** Unit vector from the scene towards the light (directional) or the light position (spot). */
  readonly toLight = T.uniform(new THREE.Vector3(0, 1, 0));
  /** Directional: tan of the half angle. Spot: radius of the emitter in metres. */
  private softness = T.uniform(0.0087);
  private material: THREE.NodeMaterial;
  /** Lets a good half of the light through: glass and ice. */
  private glass: THREE.NodeMaterial;
  private roomDirty = true;
  private watch = new Watch();
  private stale = true;
  /** Where the shadows on the table have changed since each map was last drawn. */
  private due = { sun: new Squares(), sky: new Squares() };
  private drawn = { sun: new Squares(), sky: new Squares() };
  /** Tiny stand-in for the maps, only to have shaders compiled. */
  private dummy = new Layer('Schattenprobe');
  private stage = new THREE.Scene();
  /** Advances while shapes may change in shaders (burning, melting); the engine sets it. */
  time = 0;
  private state: unknown;

  /** @param compareOnly WebGL 2 cannot read a depth texture that it also compares: penumbrae then have one width. */
  constructor(cfg: KeyLightConfig, bounds: THREE.Box3, private compareOnly = false) {
    this.spot = cfg.type === 'spot';
    const dir = new THREE.Vector3(...cfg.direction).normalize();
    const color = new THREE.Color(...cfg.color);
    this.light = this.spot
      ? new THREE.SpotLight(color, cfg.intensity, 0, THREE.MathUtils.degToRad((cfg.angle ?? 60) / 2), 0.35, 2)
      : new THREE.DirectionalLight(color, cfg.intensity);
    this.light.name = 'Hauptlicht';
    this.light.layers.enableAll();
    const center = new THREE.Vector3();
    if (this.spot) this.light.position.set(...(cfg.position ?? [0, 2, 0]));
    else this.light.position.copy(dir).multiplyScalar(-6);
    this.light.target.position.copy(this.light.position).add(dir);
    this.light.castShadow = true;
    (this.light.shadow as unknown as { shadowNode: N }).shadowNode = new KeyShadowNode(this);
    (this.toLight.value as THREE.Vector3).copy(this.spot ? this.light.position : dir.clone().negate());
    this.softness.value = this.spot ? (cfg.radius ?? 0.035) : Math.tan(THREE.MathUtils.degToRad(cfg.angularRadius ?? 0.5));

    if (this.spot) {
      const p = this.light.position;
      const cone = Math.min(150, (cfg.angle ?? 60) + 4);
      this.room.camera = new THREE.PerspectiveCamera(cone, 1, 0.08, bounds.getSize(center).length() + 1);
      this.parts.camera = new THREE.PerspectiveCamera(cone, 1, 0.08, 4);
      for (const l of [this.room, this.parts]) {
        l.camera.position.copy(p);
        l.camera.up.set(Math.abs(dir.y) > 0.95 ? 1 : 0, Math.abs(dir.y) > 0.95 ? 0 : 1, 0);
        l.camera.lookAt(p.clone().add(dir));
      }
    } else {
      this.room.camera = fitOrtho(bounds, dir);
      this.parts.camera = fitOrtho(new THREE.Box3(new THREE.Vector3(-1.34, -0.02, -0.74), new THREE.Vector3(1.34, 1.35, 0.74)), dir);
    }
    this.material = new THREE.NodeMaterial();
    this.material.name = 'Schattenpass';
    this.material.colorNode = T.vec4(0, 0, 0, 1);
    this.material.blending = THREE.NoBlending;
    this.material.fog = false;
    (this.material as unknown as { isShadowPassMaterial: boolean }).isShadowPassMaterial = true;
    this.glass = this.material.clone();
    this.glass.name = 'Schattenpass Glas';
    // Two by two pattern of the map's texels; the filter turns it into an even tone.
    const cell = T.screenCoordinate.xy.floor().mod(2);
    (this.glass as N).opacityNode = T.select(cell.x.add(cell.y).lessThan(0.5), T.float(1), T.float(0));
    this.glass.alphaTest = 0.5;
    (this.glass as unknown as { isShadowPassMaterial: boolean }).isShadowPassMaterial = true;
    this.sky.resize(1024);
  }

  /** Direction towards the bright side of the room and how one-sided its light is (0…1). */
  setSky(direction: THREE.Vector3, focus: number): void {
    // Never so flat that a single domino would darken the whole table
    const d = direction.clone();
    d.y = Math.max(d.y, 0.55 * Math.hypot(d.x, d.z));
    d.normalize();
    this.sky.camera = fitOrtho(new THREE.Box3(new THREE.Vector3(-1.34, -0.02, -0.74), new THREE.Vector3(1.34, 0.9, 0.74)), d.negate());
    this.skyAmount.value = THREE.MathUtils.clamp(focus * 1.25, 0, 0.85);
  }

  /** TSL: how much of the ambient light reaches a surface past the parts standing around it. */
  skylight(world: N, normal: N, phi: N, taps: number): N {
    const v = this.softLayer(this.sky, world, normal, phi, taps, Math.max(5, Math.round(taps * 0.75)), SKY_REACH, this.skySoftness).x;
    const facing = normal.dot(this.sky.back).smoothstep(0, 0.35);
    return T.mix(T.float(1), v, this.skyAmount.mul(facing));
  }

  setSize(parts: number, room: number): void {
    this.parts.resize(parts);
    this.room.resize(room);
    this.roomDirty = true;
  }

  /** Draws the maps again even if nothing has moved; `room` = also the one of the room. */
  refresh(room: boolean): void {
    this.stale = true;
    if (room) this.roomDirty = true;
  }

  /**
   * Renders the maps. Call once per frame before the main pipeline, with up-to-date world matrices. What has not moved
   * since the last call is left as it is. `sparing`: the soft light of the sky may be one frame behind, so while things
   * move its map is drawn in every second frame only, and movements of less than a millimetre do not count.
   */
  render(renderer: THREE.WebGPURenderer, scene: THREE.Scene, sky = false, sparing = false): Moved {
    const { due } = this;
    const changed = this.watch.look(scene, this.time, sparing ? 0.001 : 0.0002);
    const all = this.roomDirty || this.stale;
    this.stale = false;
    if (all) for (const squares of [due.sun, due.sky]) squares.fill();
    else for (const box of changed) {
      if (box.max.y < -0.01) continue; // fallen off
      const soft = this.softness.value as number;
      if (this.spot) due.sun.cast(box, this.light.position, true, soft * 0.6);
      else due.sun.cast(box, _d.copy(this.toLight.value as THREE.Vector3).negate(), false, soft * PARTS_REACH);
      const wide = this.skySoftness.value as number;
      due.sky.cast(box, _d.copy(this.sky.back.value as THREE.Vector3).negate(), false, wide * SKY_REACH);
    }
    const key = all || changed.length > 0;
    const soft = sky && (this.skyAmount.value as number) > 0;
    const drawSky = soft && !due.sky.empty && (!sparing || all || !key || !this.skyDrawn);
    this.skyDrawn = drawSky;
    if (!key && !drawSky) return STILL;
    const system = renderer.coordinateSystem;
    this.parts.commit(system);
    this.state = (THREE.RendererUtils as N).resetRendererAndSceneState(renderer as never, scene, this.state as never);
    scene.overrideMaterial = this.material;
    const auto = scene.matrixWorldAutoUpdate;
    scene.matrixWorldAutoUpdate = false;
    const name = scene.name;
    const restore = this.pick(renderer, scene);
    if (this.roomDirty) {
      this.roomDirty = false;
      this.room.commit(system);
      this.room.camera.layers.set(ROOM_LAYER);
      scene.name = 'Schatten Raum';
      renderer.setRenderTarget(this.room.target);
      renderer.render(scene, this.room.camera);
    }
    if (key) {
      this.parts.camera.layers.set(0);
      scene.name = 'Schatten Teile';
      renderer.setRenderTarget(this.parts.target);
      renderer.render(scene, this.parts.camera);
    }
    if (drawSky) {
      this.sky.commit(system);
      this.sky.camera.layers.set(0);
      scene.name = 'Himmelsschatten';
      renderer.setRenderTarget(this.sky.target);
      renderer.render(scene, this.sky.camera);
    }
    scene.name = name;
    restore();
    scene.matrixWorldAutoUpdate = auto;
    (THREE.RendererUtils as N).restoreRendererAndSceneState(renderer as never, scene, this.state as never);
    const { drawn } = this;
    const moved: Moved = { key: key ? drawn.sun.clear().add(due.sun) : null, sky: drawSky ? drawn.sky.clear().add(due.sky) : null };
    if (key) due.sun.clear();
    if (drawSky) due.sky.clear();
    return moved;
  }
  /** In the last frame, so that it can take turns. */
  private skyDrawn = false;

  /** Draws only what casts a shadow, glass with its own material. Returns the way back. */
  private pick(renderer: THREE.WebGPURenderer, scene: THREE.Scene): () => void {
    const r = renderer as unknown as {
      getRenderObjectFunction(): unknown; setRenderObjectFunction(f: unknown): void; renderObject(...a: unknown[]): void;
    };
    const fn = r.getRenderObjectFunction();
    r.setRenderObjectFunction((object: THREE.Object3D, ...rest: unknown[]) => {
      if (object.castShadow) r.renderObject(object, ...rest);
      else if (object.userData['glassShadow']) {
        scene.overrideMaterial = this.glass;
        r.renderObject(object, ...rest);
        scene.overrideMaterial = this.material;
      }
    });
    return () => r.setRenderObjectFunction(fn);
  }

  /**
   * Has the shadow shaders of an object compiled before it casts its first shadow, with `hidden` also of what is not
   * visible yet. three cannot do that for a material that stands in for others (compileAsync() looks at it too late),
   * so the object is drawn into a map of four by four texels.
   */
  warm(renderer: THREE.WebGPURenderer, object: THREE.Object3D, hidden: boolean): void {
    const { stage } = this;
    this.dummy.resize(4);
    this.state = THREE.RendererUtils.resetRendererState(renderer as never, this.state as never);
    stage.children = [object];
    stage.matrixWorldAutoUpdate = false;
    stage.overrideMaterial = this.material;
    const restore = this.pick(renderer, stage);
    renderer.setRenderTarget(this.dummy.target);
    // Shaders also depend on the kind of the camera: a lamp sees in perspective, the sky never does.
    const cameras = this.spot && (this.skyAmount.value as number) > 0 ? [this.parts.camera, this.sky.camera] : [this.parts.camera];
    for (const c of cameras) {
      c.layers.set(0);
      exposed(object, hidden, () => renderer.render(stage, c));
    }
    restore();
    stage.children = [];
    THREE.RendererUtils.restoreRendererState(renderer as never, this.state as never);
  }

  /** TSL: unit vector from a world position to the light. */
  directionTo(world: N): N {
    return this.spot ? this.toLight.sub(world).normalize() : this.toLight;
  }

  /** TSL: unit vector to where most of the ambient light comes from. */
  get skyDirection(): N {
    return this.sky.back;
  }

  /** TSL: 0/1 visibility with one hardware-filtered lookup per map, for volumetrics and particles. */
  hard(world: N): N {
    return this.lookup(this.room, world).min(this.lookup(this.parts, world));
  }

  private lookup(l: Layer, world: N): N {
    const c = this.project(l, world);
    return c.inside.select(T.texture(l.depth, c.uv).level(0).compare(c.z.sub(0.0004)), 1);
  }

  /**
   * TSL: soft visibility. Returns vec2(visibility, penumbra radius in metres); the radius tells the denoiser how much
   * blur it may add without washing out contact edges.
   */
  soft(world: N, normal: N, phi: N, taps: number, search: number): N {
    const a = this.softLayer(this.room, world, normal, phi, taps, search, 4);
    const b = this.softLayer(this.parts, world, normal, phi.add(2.4), taps, search, PARTS_REACH);
    return T.vec2(a.x.min(b.x), a.y.max(b.y));
  }

  /** TSL: visibility past the room alone, for baking. */
  roomSoft(world: N, normal: N, phi: N, taps: number, search: number): N {
    return this.softLayer(this.room, world, normal, phi, taps, search, 4).x;
  }

  /** TSL: one lookup in the map of the room. */
  roomHard(world: N): N {
    return this.lookup(this.room, world);
  }

  /** TSL: vec2(visibility, penumbra radius in metres) past the moving parts alone. */
  partsSoft(world: N, normal: N, phi: N, taps: number, search: number): N {
    return this.softLayer(this.parts, world, normal, phi, taps, search, PARTS_REACH);
  }

  /** TSL: cheap visibility without noise: four filtered lookups, always the same small softness. For parts on parts. */
  partsFixed(world: N, normal: N): N {
    return this.fixedLayer(this.parts, world, normal, 1.6, CROSS);
  }

  /** TSL: the same for the light that comes in through the windows. */
  skyFixed(world: N, normal: N): N {
    const facing = normal.dot(this.sky.back).smoothstep(0, 0.35);
    return T.mix(T.float(1), this.fixedLayer(this.sky, world, normal, 4, RING), this.skyAmount.mul(facing));
  }

  /** TSL: where the light that reaches this point would have hit the table top. */
  toTable(world: N): N {
    const d = this.spot ? world.sub(this.toLight) : this.toLight.negate();
    return world.xz.sub(d.xz.mul(world.y.div(d.y.min(-0.02))));
  }

  /** @param radius in texels */
  private fixedLayer(l: Layer, world: N, normal: N, radius: number, pattern: readonly (readonly [number, number])[]): N {
    const spot = l !== this.sky && this.spot;
    const { near, far, extent, size, depth } = l;
    return T.Fn(() => {
      const lit = T.float(1).toVar();
      const first = this.project(l, world, spot);
      T.If(first.inside, () => {
        const dist = (spot ? near.mul(far).div(far.sub(first.z.mul(far.sub(near)))) : T.float(1)).toVar();
        const texel = (spot ? dist.mul(extent.x) : extent.x).div(size).toVar();
        const c = this.project(l, world.add(normal.mul(texel.mul(1.2))), spot);
        const grad = T.vec2(normal.dot(l.right), normal.dot(l.up).negate()).div(normal.dot(l.back).max(0.12)).toVar();
        const toZ = (m: N): N => (spot ? m.mul(near).mul(far).div(far.sub(near)).div(dist.mul(dist)) : m.div(far.sub(near)));
        const margin = texel.mul(grad.length().mul(0.7).add(0.6)).toVar();
        lit.assign(0);
        for (const [x, y] of pattern) {
          const o = T.vec2(x * radius, y * radius);
          lit.addAssign(T.texture(depth, c.uv.add(o.div(size))).level(0).compare(c.z.add(toZ(o.dot(grad).mul(texel).sub(margin)))));
        }
        lit.divAssign(pattern.length);
      });
      return lit;
    })();
  }

  private project(l: Layer, world: N, spot = this.spot): { uv: N; z: N; inside: N; w: N } {
    const h = l.matrix.mul(T.vec4(world, 1)).toVar();
    const c = (spot ? h.xyz.div(h.w) : h.xyz).toVar();
    const inside = c.x.greaterThan(0.002).and(c.x.lessThan(0.998)).and(c.y.greaterThan(0.002)).and(c.y.lessThan(0.998))
      .and(c.z.greaterThan(0)).and(c.z.lessThan(1));
    return { uv: c.xy, z: c.z, inside: spot ? inside.and(h.w.greaterThan(0)) : inside, w: h.w };
  }

  private softLayer(l: Layer, world: N, normal: N, phi: N, taps: number, search: number, reach: number, soft: N = null): N {
    const spot = this.spot && soft === null;
    const softness = soft ?? this.softness;
    const { near, far, extent, size, depth } = l;
    const linear = (z: N): N => (spot ? near.mul(far).div(far.sub(z.mul(far.sub(near)))) : z.mul(far.sub(near)));
    return T.Fn(() => {
      const res = T.vec2(1, 0).toVar();
      const texelAt = (d: N): N => (spot ? d.mul(extent.x).div(size) : extent.x.div(size));
      const first = this.project(l, world, spot);
      T.If(first.inside, () => {
        const receiver = linear(first.z).toVar();
        const texel = texelAt(receiver).toVar();
        const c = this.project(l, world.add(normal.mul(texel.mul(0.8))), spot);
        // The receiver is a plane: every sample is compared with the depth of that plane at its own position. A single
        // bias for the whole disc would have to be so large under a low sun that shadows lose touch with their objects.
        const grad = T.vec2(normal.dot(l.right), normal.dot(l.up).negate()).div(normal.dot(l.back).max(0.12)).toVar();
        const margin = texel.mul(grad.length().mul(0.7).add(0.6)).toVar();
        const dist = linear(c.z).toVar();
        const toUv = (r: N): N => (spot ? r.div(dist.mul(extent)) : r.div(extent));
        // meters of light-space depth → projected depth
        const toZ = (m: N): N => (spot ? m.mul(near).mul(far).div(far.sub(near)).div(dist.mul(dist)) : m.div(far.sub(near)));
        const maxR = (spot ? softness.mul(0.6) : softness.mul(reach)).max(texel.mul(2)).toVar();
        const filtered = (r: N): N => {
          const ruv = toUv(r).toVar();
          const lit = T.float(0).toVar();
          T.Loop({ start: T.int(0), end: T.int(taps), type: 'int', condition: '<' }, ({ i }: { i: N }) => {
            const o = T.vogelDiskSample(i, T.int(taps), phi.add(1.7)).toVar();
            lit.addAssign(T.texture(depth, c.uv.add(o.mul(ruv))).level(0).compare(c.z.add(toZ(o.dot(grad).mul(r).sub(margin)))));
          });
          return T.vec2(lit.div(taps), r);
        };
        if (this.compareOnly) {
          res.assign(filtered(texel.mul(2.5).toVar()));
          return;
        }
        const sum = T.float(0).toVar();
        const count = T.float(0).toVar();
        const rs = toUv(maxR).toVar();
        T.Loop({ start: T.int(0), end: T.int(search), type: 'int', condition: '<' }, ({ i }: { i: N }) => {
          const o = T.vogelDiskSample(i, T.int(search), phi).toVar();
          const d = T.texture(depth).load(T.ivec2(c.uv.add(o.mul(rs)).mul(size).floor().clamp(0, size.sub(1)))).r.toVar();
          T.If(d.lessThan(c.z.add(toZ(o.dot(grad).mul(maxR).sub(margin.mul(1.5))))), () => {
            sum.addAssign(linear(d));
            count.addAssign(1);
          });
        });
        T.If(count.greaterThan(0), () => {
          const blocker = sum.div(count).toVar();
          const gap = dist.sub(blocker).max(0).toVar();
          const penumbra = (spot ? gap.mul(softness).div(blocker) : gap.mul(softness)).toVar();
          const r = penumbra.clamp(texel.mul(0.9), maxR).toVar();
          res.assign(filtered(r));
        });
      });
      return res;
    })();
  }

  dispose(): void {
    this.light.removeFromParent();
    this.light.target.removeFromParent();
    this.light.dispose();
    this.room.dispose();
    this.parts.dispose();
    this.sky.dispose();
    this.dummy.dispose();
    this.material.dispose();
    this.glass.dispose();
  }
}

/** Rotated grids: their steps fall on different sub-texels, so the hardware filter melts them into one smooth edge. */
const CROSS = [[0.82, 0.34], [-0.34, 0.82], [-0.82, -0.34], [0.34, -0.82]] as const;
const RING = [[0, 0], [0.92, 0.38], [-0.38, 0.92], [-0.92, -0.38], [0.38, -0.92]] as const;

/** How far away from what casts it a shadow still gets softer, metres. */
const PARTS_REACH = 1.6;
const SKY_REACH = 0.3;

/** Which of the maps of the moving parts have been drawn anew, and where on the table that may show. */
export interface Moved { key: Squares | null; sky: Squares | null }
const STILL: Moved = { key: null, sky: null };
const _d = new THREE.Vector3();

/** Opaque surfaces read the denoised screen-space mask; glass, smoke and other passes evaluate the maps directly. */
class KeyShadowNode extends THREE.Node {
  static get type(): string {
    return 'KeyShadowNode';
  }
  constructor(private owner: KeyShadow) {
    super('float');
  }
  override isCacheable(): boolean {
    return false;
  }
  override setup(builder: N): N {
    const table = builder.context.tableShadow;
    if (table) return table.sun(this.owner, builder.material);
    const mask = builder.context.shadowMask;
    if (mask && builder.material.transparent !== true) return mask;
    const phi = T.interleavedGradientNoise(T.screenCoordinate.xy).mul(6.283);
    return this.owner.soft(T.positionWorld, T.normalWorldGeometry, phi, 6, 5).x;
  }
}

/** Tight orthographic light camera around a box; everything between the light and the box still casts. */
function fitOrtho(box: THREE.Box3, dir: THREE.Vector3): THREE.OrthographicCamera {
  const cam = new THREE.OrthographicCamera();
  const center = box.getCenter(new THREE.Vector3());
  const back = 8;
  cam.position.copy(center).addScaledVector(dir, -back);
  // The table's long axis is aligned with the map so that no texels are wasted on corners.
  cam.up.set(0, 0, 1);
  if (Math.abs(dir.z) > 0.9) cam.up.set(0, 1, 0);
  cam.lookAt(center);
  cam.updateMatrixWorld(true);
  const p = new THREE.Vector3();
  const ext = new THREE.Box3();
  for (let i = 0; i < 8; i++) {
    p.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z);
    ext.expandByPoint(p.applyMatrix4(cam.matrixWorldInverse));
  }
  cam.left = ext.min.x - 0.02;
  cam.right = ext.max.x + 0.02;
  cam.bottom = ext.min.y - 0.02;
  cam.top = ext.max.y + 0.02;
  cam.near = Math.max(0.1, -ext.max.z - 1.5);
  cam.far = -ext.min.z + 0.05;
  return cam;
}
