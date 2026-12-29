import * as THREE from 'three/webgpu';
import type { BodyRef, PartInstance, SimWorld } from '../../sim/index.ts';
import { vfx } from '../vfx/index.ts';
import type { Vfx } from '../vfx/index.ts';
import { PartView, poseMatrix } from '../view.ts';
import { SLOTS } from './_anschluss.ts';
import { Links } from './_schnur.ts';
export { Cord, Twin } from './_schnur.ts';

/** Base of everything that burns, bangs or melts: shared effects, and clearing up when the machine is reset. */
export abstract class FireView extends PartView {
  protected fx!: Vfx;
  private seen: SimWorld | null = null;
  private links?: Links;

  override async load(part: PartInstance): Promise<void> {
    await super.load(part);
    this.fx = vfx(this.ctx);
  }

  override update(part: PartInstance, alpha: number, dt: number, world: SimWorld): void {
    super.update(part, alpha, dt, world);
    if (!this.fx) return;
    this.fx.enter(world);
    if (this.seen !== world) {
      this.seen = world;
      this.reset(part);
      this.links?.lay(part, world);
    }
    this.show(part, alpha, dt, world);
    this.links?.update(dt, world);
    this.fx.tick(dt);
  }

  /** Pieces of cord from this part to everything it can light or be lit by, made of the material of its own cord. */
  protected connect(cord: THREE.Mesh | undefined): void {
    if (cord && !this.ctx.preview) this.links = new Links(this.group, cord, SLOTS[this.partId] ?? 0, this.ctx, this.fx.fuse(), (at) => this.fx.hiss(at, 0.7));
  }

  /** The machine stands ready again (also called before the first frame). */
  protected reset(_part: PartInstance): void {}

  /** Once per frame, after the nodes have followed their bodies. */
  protected abstract show(part: PartInstance, alpha: number, dt: number, world: SimWorld): void;

  override objects(): THREE.Object3D[] {
    return this.fx?.root.parent ? [...super.objects(), this.fx.root] : super.objects();
  }

  override dispose(): void {
    this.links?.dispose();
    super.dispose();
  }

  protected node(name: string): THREE.Object3D | undefined {
    return this.nodes.get(name) ?? this.group.getObjectByName(name);
  }

  /**
   * First mesh whose material has this name (Blender may have appended a number), or that has it itself: the tablet files
   * keep only one of several equal materials, and the wax of the candle ends up with the name of the dish's.
   */
  protected mesh(material: string, root: THREE.Object3D = this.group): THREE.Mesh | undefined {
    let found: THREE.Mesh | undefined;
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!found && m.isMesh && [(m.material as THREE.Material).name, m.name].some((n) => n.split('.')[0] === material)) found = m;
    });
    return found;
  }

  /** Hangs nodes into a new group with its origin at a part-local point. (Compressed GLBs do not keep their origins.) */
  protected pivot(x: number, y: number, z: number, ...nodes: (THREE.Object3D | undefined)[]): THREE.Group {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    this.group.add(g);
    g.updateWorldMatrix(true, false);
    for (const n of nodes) if (n) g.attach(n);
    return g;
  }

  /** Part-local point → world. */
  protected toWorld(x: number, y: number, z: number, out = new THREE.Vector3()): THREE.Vector3 {
    this.group.updateMatrix();
    return out.set(x, y, z).applyMatrix4(this.group.matrix);
  }
}

/** Interpolated pose of a body (shared matrix, copy it). */
export const poseOf = poseMatrix;

/** How far a flame at `at` leans in the wind, in flame heights. */
export function breeze(world: SimWorld, at: THREE.Vector3, self: BodyRef | undefined, out: THREE.Vector3): THREE.Vector3 {
  out.set(0, 0, 0);
  const air = world.windZones.length ? world.airSpeedAt(at, self) : 0;
  if (air < 0.03) return out;
  for (const w of world.windZones) {
    if (!w.active()) continue;
    const o = w.origin();
    const d = w.dir();
    const along = (at.x - o.x) * d.x + (at.y - o.y) * d.y + (at.z - o.z) * d.z;
    if (along > 0) out.add(_d.set(d.x, 0, d.z));
  }
  return out.lengthSq() > 0 ? out.normalize().multiplyScalar(Math.min(1.15, air * 1.1)) : out;
}
const _d = new THREE.Vector3();
