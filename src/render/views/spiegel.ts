import * as THREE from 'three/webgpu';
import type { PartInstance, SimWorld } from '../../sim/index.ts';
import { ownMaterial } from '../engine-materials.ts';
import { T } from '../engine-tsl.ts';
import type { N } from '../engine-tsl.ts';
import { ROOM_LAYER } from '../environment-shadow.ts';
import { PartView } from '../view.ts';
import type { ViewContext } from '../view.ts';

/** Where the glass is, in metres of the body that carries it: it lies in the plane x = 0 and faces +X. */
export interface Glass { half: number; y0: number; y1: number }
const GLASS: Glass = { half: 0.075, y0: 0.04, y1: 0.15 };
const TINT = T.vec3(0.8, 0.825, 0.82);
/** What stands closer to the glass than this is not mirrored (the brass claws). */
const SKIP = 0.004;

/**
 * What an eye behind the glass sees through it: the scene is drawn once more from the mirrored position of the camera,
 * with a skewed frustum whose near plane is the glass itself. So nothing behind the mirror gets into the picture, the
 * picture fits the glass exactly, and only the little that is visible in it has to be drawn.
 *
 * It runs by itself whenever the main camera draws the glass, and only then.
 */
class Portal extends THREE.Node {
  static get type(): string {
    return 'SpiegelPortal';
  }
  readonly target: THREE.RenderTarget;
  readonly view = new THREE.PerspectiveCamera();
  active = true;
  /** 0 until there is a picture; then the panorama reflection of the metal gives way to it. */
  readonly ready = T.uniform(0);
  private frame = -1;
  private state: N = {};
  /** A mirror in a mirror shows its picture of the last frame. */
  private static busy = false;
  /** Those that save work take turns, one in every second frame. */
  private static readonly thrifty = new Set<Portal>();
  private static last = -9;
  private drawn = -99;
  private readonly eye = new THREE.Matrix4();

  /** @param thrifty for a tablet: a smaller picture, drawn less often, and hardly ever while nothing moves */
  constructor(private glass: THREE.Mesh, private anchor: THREE.Object3D, private size: Glass, private thrifty: boolean) {
    super('vec4');
    if (thrifty) Portal.thrifty.add(this);
    const k = thrifty ? 0.5 : 1;
    const [w, h] = [2 * size.half, size.y1 - size.y0].map((x) => Math.round(480 * x) * 8 * k) as [number, number];
    this.target = new THREE.RenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 });
    const t = this.target.texture;
    t.name = 'Spiegelbild';
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    this.view.name = 'Spiegelauge';
    this.view.layers.enable(ROOM_LAYER);
    (this as N).updateBeforeType = THREE.NodeUpdateType.RENDER;
  }

  override setup(): N {
    // Quantised meshes are scaled, so go back to metres of the part first.
    const p = T.uniform(_inv.copy(this.anchor.matrixWorld).invert().multiply(this.glass.matrixWorld).clone()).mul(T.vec4(T.positionLocal, 1)).xyz;
    const n = T.normalLocal;
    // The ground facet bends the view like a prism.
    const { half, y0, y1 } = this.size;
    const size = T.uniform(new THREE.Vector3(2 * half, y1, y0 - y1)); // no constants: mirrors of any size share a shader
    const uv = T.vec2(p.z.div(size.x).add(0.5), p.y.sub(size.y).div(size.z)).add(T.vec2(n.z, n.y.negate()).mul(0.35));
    return T.texture(this.target.texture, uv.clamp(0.002, 0.998));
  }

  override updateBefore(frame: N): undefined {
    const { renderer, scene, camera, frameId } = frame as { renderer: N; scene: THREE.Scene; camera: THREE.PerspectiveCamera; frameId: number };
    // Shadow cameras see either the room or the parts, only the eye of the player sees both.
    if (Portal.busy || !this.active || this.frame === frameId || !camera.isPerspectiveCamera || !camera.layers.isEnabled(0) || !camera.layers.isEnabled(ROOM_LAYER)) return;
    this.frame = frameId;
    if (this.thrifty && this.ready.value && !this.due(frameId, scene, camera)) return;
    if (!this.aim(camera, renderer.coordinateSystem)) return;
    if (this.ready.value === 0) this.match(renderer.getRenderTarget() as THREE.RenderTarget | null);
    Portal.busy = true;
    this.glass.visible = false;
    this.state = THREE.RendererUtils.resetRendererState(renderer, this.state);
    const name = scene.name;
    scene.name = 'Spiegelbild';
    renderer.setRenderTarget(this.target);
    renderer.render(scene, this.view);
    scene.name = name;
    THREE.RendererUtils.restoreRendererState(renderer, this.state);
    this.glass.visible = true;
    Portal.busy = false;
    this.ready.value = 1;
    this.drawn = Portal.last = frameId;
    this.eye.copy(camera.matrixWorld);
  }

  /** The whole room for a few square centimetres of glass is a lot: a twentieth of a second late is soon enough. */
  private due(frameId: number, scene: THREE.Scene, camera: THREE.Camera): boolean {
    if (frameId - Portal.last < 2) return false;
    const moving = frameId - ((scene.userData['moved'] as number | undefined) ?? frameId) < 3 || !this.eye.equals(camera.matrixWorld);
    // Lamps that change without anything moving are still noticed, only a little later.
    return frameId - this.drawn >= (moving ? 2 * Portal.thrifty.size : 20);
  }

  /** Shaders are bound to the format of the picture. With the same one as the main picture there is nothing to compile. */
  private match(main: THREE.RenderTarget | null): void {
    if (main?.textures.length !== 1) return;
    const [from, to] = [main.texture, this.target.texture];
    if (from.type === to.type && from.internalFormat === to.internalFormat && main.samples === this.target.samples) return;
    this.target.dispose();
    this.target.samples = main.samples;
    to.type = from.type;
    to.internalFormat = from.internalFormat;
  }

  /** False if the camera is behind the mirror. */
  private aim(camera: THREE.PerspectiveCamera, system: THREE.CoordinateSystem): boolean {
    const m = this.anchor.matrixWorld;
    const e = _e.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(_inv.copy(m).invert());
    if (e.x < 0.004) return false;
    const { view, size } = this;
    // Seen from behind the glass, right is +Z and the line of sight is +X.
    view.position.set(-e.x, e.y, e.z).applyMatrix4(m);
    view.quaternion.setFromRotationMatrix(_rot.makeBasis(_x.set(0, 0, 1), _y.set(0, 1, 0), _z.set(-1, 0, 0)).premultiply(_inv.extractRotation(m)));
    view.updateMatrixWorld(true);
    const near = e.x + SKIP;
    const k = near / e.x;
    view.near = near;
    view.far = near + 12;
    view.coordinateSystem = system;
    (view as N)._reversedDepth = (camera as N)._reversedDepth;
    view.projectionMatrix.makePerspective((-size.half - e.z) * k, (size.half - e.z) * k, (size.y1 - e.y) * k, (size.y0 - e.y) * k, view.near, view.far, system, (camera as N).reversedDepth);
    view.projectionMatrixInverse.copy(view.projectionMatrix).invert();
    return true;
  }

  override dispose(): void {
    super.dispose();
    Portal.thrifty.delete(this);
    this.target.dispose();
  }
}

/**
 * Turns the mesh with the material `spiegel` into a real mirror. On weak devices it shows the panorama of the room, in an
 * inventory picture, which has no room to mirror, the slanted gleam by which one draws a mirror.
 */
export class Mirror {
  private portal: Portal | null = null;
  private material: THREE.Material | null = null;

  /** @param anchor an object with the pose of the body that carries the glass, unscaled */
  constructor(private ctx: ViewContext, roots: THREE.Object3D[], anchor: THREE.Object3D, size: Glass = GLASS) {
    if (ctx.preview && (ctx.scene as Partial<THREE.Scene>).isScene) return;
    for (const root of roots) root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || (mesh.material as THREE.Material).name !== 'spiegel' || this.material) return;
      const m = ownMaterial(mesh) as N;
      if (ctx.preview) this.sketch(m, mesh, anchor, size);
      else {
        this.portal = new Portal(mesh, anchor, size, ctx.detail() < 0.6);
        m.colorNode = TINT.mul(this.portal.ready.oneMinus());
        m.emissiveNode = (this.portal as N).rgb.mul(TINT).mul(this.portal.ready);
      }
      m.needsUpdate = true;
      this.material = m;
    });
  }

  private sketch(m: N, mesh: THREE.Mesh, anchor: THREE.Object3D, { y0, y1 }: Glass): void {
    const p = T.uniform(_inv.copy(anchor.matrixWorld).invert().multiply(mesh.matrixWorld).clone()).mul(T.vec4(T.positionLocal, 1)).xyz;
    const s = p.y.sub(y0).add(p.z.mul(-0.7));
    const gleam = T.max(s.smoothstep(0.052, 0.054).mul(s.smoothstep(0.079, 0.077)), s.smoothstep(0.084, 0.086).mul(s.smoothstep(0.093, 0.091)));
    m.colorNode = T.vec3(0.1);
    m.emissiveNode = T.mix(T.vec3(0.2, 0.27, 0.31), T.vec3(0.62, 0.72, 0.76), p.y.sub(y0).div(y1 - y0)).mul(gleam.mul(0.5).add(1));
  }

  update(): void {
    const { portal } = this;
    if (!portal) return;
    portal.active = this.ctx.detail() >= 0.5;
    if (!portal.active) portal.ready.value = 0;
  }

  dispose(): void {
    this.portal?.dispose();
    this.material?.dispose();
  }
}

export class SpiegelView extends PartView {
  override readonly iconYaw = -70;
  private mirror: Mirror | null = null;

  override async load(part: PartInstance): Promise<void> {
    await super.load(part);
    this.mirror = new Mirror(this.ctx, [this.group], this.group);
  }

  override update(part: PartInstance, alpha: number, dt: number, world: SimWorld): void {
    super.update(part, alpha, dt, world);
    this.mirror?.update();
  }

  override dispose(): void {
    this.mirror?.dispose();
    super.dispose();
  }
}

const _e = new THREE.Vector3();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _inv = new THREE.Matrix4();
const _rot = new THREE.Matrix4();
