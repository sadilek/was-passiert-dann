import * as THREE from 'three/webgpu';
import type { N } from './engine-tsl.ts';
import type { Look } from './post.ts';

/** Meshes on this layer are drawn into the mask. */
const LAYER = 2;
/** Edge lengths of the mask. The outline is two pixels wide and drawn with a little room around the part. */
const SIZES = [512, 1024, 2048];
const ROOM = 8;

/**
 * The mask from which the last pass takes the outline of a part. It used to be as large as the picture, and that made the frame
 * 15 percent more expensive. The resolution is chosen when a room appears, so that a frame just fits (quality.ts), and nobody has
 * selected anything by then: with a selected part, frames were left out whenever the view was turned. Now the mask is a
 * square around the part, and only that part is looked at to draw it.
 */
export class Outline {
  readonly mask = new THREE.RenderTarget(SIZES[0], SIZES[0], { type: THREE.UnsignedByteType, format: THREE.RedFormat, depthBuffer: false, samples: 4 });
  private material = new THREE.MeshBasicNodeMaterial();
  private stage = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera();
  private roots: THREE.Object3D[] = [];
  private meshes: THREE.Mesh[] = [];
  private state: unknown;

  /** @param look tells the last pass where the mask lies */
  constructor(private look: Look) {
    const { material, stage, camera, mask } = this;
    material.name = stage.name = mask.texture.name = 'Umriss';
    material.color.set(0xffffff);
    material.side = THREE.DoubleSide;
    material.blending = THREE.NoBlending; // the mask has no alpha channel to blend with
    stage.overrideMaterial = material;
    stage.matrixWorldAutoUpdate = camera.matrixWorldAutoUpdate = false;
    camera.layers.set(LAYER);
  }

  /** @param roots of the part, which stay where they are in the scene; none: lets go of the last one */
  around(roots: THREE.Object3D[]): void {
    for (const m of this.meshes) m.layers.disable(LAYER);
    this.meshes = [];
    for (const root of roots) root.traverse((o) => {
      if (!(o as THREE.Mesh).isMesh || o.userData['effect']) return;
      o.layers.enable(LAYER);
      this.meshes.push(o as THREE.Mesh);
    });
    this.stage.children = this.roots = roots;
    this.size = 0;
  }
  private size = 0;

  /** @param most edge length in pixels that this device can afford */
  draw(renderer: THREE.WebGPURenderer, from: THREE.PerspectiveCamera, most: number): void {
    const { width, height } = renderer.domElement;
    const box = this.place(from);
    // In pixels, from the upper left corner. Whole ones, so that the edge does not flicker while the view turns.
    const x = Math.round(((box.min.x + box.max.x) / 4 + 0.5) * width), y = Math.round((0.5 - (box.min.y + box.max.y) / 4) * height);
    const need = Math.ceil(Math.max((box.max.x - box.min.x) * width, (box.max.y - box.min.y) * height) / 2) + 2 * ROOM;
    // It only grows as long as the part is the same: a new size means a new texture.
    this.size = Math.max(this.size, Math.min(most, SIZES.find((s) => s >= need) ?? most));
    const side = Math.max(this.size, need);
    this.mask.setSize(this.size, this.size);
    (this.look.outlineBox.value as THREE.Vector4).set((x - side / 2) / width, (y - side / 2) / height, side / width, side / height);

    const { camera } = this, [sx, sy] = [width / side, height / side];
    camera.coordinateSystem = from.coordinateSystem;
    camera.matrixWorld.copy(from.matrixWorld);
    camera.matrixWorldInverse.copy(from.matrixWorldInverse);
    camera.projectionMatrix.set(sx, 0, 0, (1 - (2 * x) / width) * sx, 0, sy, 0, ((2 * y) / height - 1) * sy, 0, 0, 1, 0, 0, 0, 0, 1).multiply(from.projectionMatrix);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    // A part that is just being built anew is no longer in the scene and must not be prepared again.
    if (this.roots.some((r) => !r.parent)) this.stage.children = this.roots.filter((r) => r.parent);
    this.state = THREE.RendererUtils.resetRendererState(renderer as never, this.state as never);
    renderer.setRenderTarget(this.mask);
    renderer.render(this.stage, camera);
    THREE.RendererUtils.restoreRendererState(renderer as never, this.state as never);
  }

  /** The part on the screen, both directions from -1 to 1, not beyond the edges. */
  private place(camera: THREE.PerspectiveCamera): THREE.Box2 {
    const { world, screen } = this;
    world.makeEmpty();
    for (const m of this.meshes) {
      const own = (m as N).boundingBox === undefined ? m.geometry : (m as N); // several copies in one mesh
      if (!own.boundingBox) own.computeBoundingBox();
      world.union(this.one.copy(own.boundingBox).applyMatrix4(m.matrixWorld));
    }
    screen.makeEmpty();
    for (let i = 0; i < 8 && !world.isEmpty(); i++) {
      const p = this.corner.set(i & 1 ? world.max.x : world.min.x, i & 2 ? world.max.y : world.min.y, i & 4 ? world.max.z : world.min.z).applyMatrix4(camera.matrixWorldInverse);
      if (p.z > -camera.near) return screen.copy(ALL); // reaches behind the camera
      p.applyMatrix4(camera.projectionMatrix);
      screen.expandByPoint(this.dot.set(p.x, p.y));
    }
    screen.intersect(ALL);
    return screen.isEmpty() ? screen.copy(NONE) : screen;
  }
  private world = new THREE.Box3();
  private one = new THREE.Box3();
  private screen = new THREE.Box2();
  private corner = new THREE.Vector3();
  private dot = new THREE.Vector2();
}

const ALL = new THREE.Box2(new THREE.Vector2(-1, -1), new THREE.Vector2(1, 1));
const NONE = new THREE.Box2(new THREE.Vector2(0, 0), new THREE.Vector2(0, 0));
