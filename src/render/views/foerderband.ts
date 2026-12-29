import * as THREE from 'three/webgpu';
import { DT } from '../../sim/index.ts';
import type { Params, PartInstance, SimWorld } from '../../sim/index.ts';
import { T } from '../engine-tsl.ts';
import type { N } from '../engine-tsl.ts';
import { lookUp, perMaterial } from '../engine-common.ts';
import type { ViewContext } from '../view.ts';
import { needsOf } from './bahn.ts';
import { StromView } from './strom.ts';
import { Posts } from './stuetzen.ts';

/** Printed by pipeline/parts/c_foerderband.py. */
const LENGTH = 1.07369;
const REPEATS = 3;
const DRUM = 0.0225;
const TEETH = 30 / 13;

/** The same nodes for all belts, so that they share one shader. */
const UV = T.uv().sub(T.vec2(lookUp('_shift', 'float'), 0));
const nodes = new WeakMap<THREE.Texture, object>();

/** Belt that really runs: the texture slides along the loop, drum and gears turn with it. Off the ground it stands on posts. */
export class FoerderbandView extends StromView {
  private belts: { value: number }[] = [];
  private drum = new THREE.Group();
  private pinion = new THREE.Group();
  private posts: Posts;

  constructor(ctx: ViewContext, partId: string, params: Params) {
    super(ctx, partId, params);
    this.posts = new Posts(needsOf(partId, params));
  }

  override async load(part: PartInstance): Promise<void> {
    await super.load(part);
    this.drum = this.joint('walze');
    this.pinion = this.joint('ritzel');
    for (const mesh of this.meshes('band')) {
      const m = this.own(mesh) as N;
      if (!m.map) continue;
      if (!nodes.has(m.map)) nodes.set(m.map, {
        colorNode: T.texture(m.map, UV), roughnessNode: T.texture(m.roughnessMap, UV).g, metalnessNode: T.texture(m.metalnessMap, UV).b,
        normalNode: T.normalMap(T.texture(m.normalMap, UV)),
      });
      Object.assign(m, nodes.get(m.map));
      this.belts.push(perMaterial(m, '_shift', 0));
    }
    await this.posts.load(this.ctx);
    this.group.add(this.posts.mesh);
  }

  override update(part: PartInstance, alpha: number, dt: number, world: SimWorld): void {
    super.update(part, alpha, dt, world);
    this.posts.update(part, world);
    const way = Math.max(0, (part.state['phase'] as number) - (1 - alpha) * (part.state['speed'] as number) * DT);
    for (const b of this.belts) b.value = ((way / LENGTH) * REPEATS) % 1;
    this.drum.rotation.z = -way / DRUM;
    this.pinion.rotation.z = (way / DRUM) * TEETH;
  }

  protected override lit(_key: 'channel' | 'ausgang', part: PartInstance): boolean {
    return part.state['on'] === true;
  }

  override dispose(): void {
    this.posts.dispose();
    super.dispose();
  }
}
