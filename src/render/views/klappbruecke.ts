import type * as THREE from 'three/webgpu';
import type { Params, PartInstance, SimWorld } from '../../sim/index.ts';
import { deg } from '../../sim/math.ts';
import { PORTAL } from '../../sim/parts/klappbruecke.ts';
import type { ViewContext } from '../view.ts';
import { needsOf, tint } from './bahn.ts';
import { StromView } from './strom.ts';
import { Posts } from './stuetzen.ts';

/** Drawbridge: leaf and balance beams turn by the same angle, so the chains between them stay upright and only travel along. */
export class KlappbrueckeView extends StromView {
  private posts: Posts;
  private turning: THREE.Object3D[] = [];
  private chain: { node: THREE.Object3D; at: THREE.Vector3 } | null = null;

  constructor(ctx: ViewContext, partId: string, params: Params) {
    super(ctx, partId, params);
    this.posts = new Posts(needsOf(partId, params));
  }

  override async load(part: PartInstance): Promise<void> {
    await super.load(part);
    for (const mesh of this.meshes()) {
      if ((mesh.material as THREE.Material).name.startsWith('kanal')) continue;
      this.own(mesh);
      tint(mesh, part);
    }
    // The model is lowered. Its nodes are not named like the sim bodies, or they would count from the pose at the start.
    this.turning = [this.joint('blatt'), this.joint('waage')];
    const node = this.joint('kette');
    this.chain = { node, at: node.position.clone() };
    await this.posts.load(this.ctx);
    this.group.add(this.posts.mesh);
  }

  override update(part: PartInstance, alpha: number, dt: number, world: SimWorld): void {
    super.update(part, alpha, dt, world);
    this.posts.update(part, world);
    const a = deg(part.state['winkel'] as number);
    for (const g of this.turning) g.rotation.z = a;
    if (!this.chain) return; // still loading
    const { node, at } = this.chain;
    node.position.set(at.x + PORTAL.arm * (Math.cos(a) - 1), at.y + PORTAL.arm * Math.sin(a), at.z);
  }

  override dispose(): void {
    this.posts.dispose();
    super.dispose();
  }
}
