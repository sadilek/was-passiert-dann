import * as THREE from 'three/webgpu';
import type { PartInstance } from '../../sim/index.ts';
import { PartView, poseMatrix } from '../view.ts';
import type { ViewContext } from '../view.ts';

const STONES = 10;

/**
 * Single domino, row and curve share `domino.glb`: ten different stones `s0`…`s9`. Every body is dealt one of them, turned
 * and flipped at random, but always the same one for the same part.
 */
export class DominoView extends PartView {
  override modelFile(): string {
    return 'domino';
  }

  override async load(part: PartInstance): Promise<void> {
    const ctx = this.ctx;
    this.ctx = Object.assign(Object.create(ctx) as ViewContext, {
      loadModel: async (f: string) => deal(await ctx.loadModel(f), part),
    });
    await super.load(part);
    this.ctx = ctx;
  }
}

function deal(set: THREE.Group | null, part: PartInstance): THREE.Group | null {
  if (!set) return null;
  const base = new THREE.Matrix4().compose(
    new THREE.Vector3(part.pos.x, part.pos.y, part.pos.z),
    new THREE.Quaternion(part.rot.x, part.rot.y, part.rot.z, part.rot.w), new THREE.Vector3(1, 1, 1),
  ).invert();
  let seed = 7;
  for (const c of part.id) seed = (seed * 31 + c.charCodeAt(0)) % 9973;
  const out = new THREE.Group();
  let i = 0;
  for (const b of part.bodies.values()) {
    if (!b.name.startsWith('stein')) continue;
    const k = seed + i * 3; // 3 and 10 share no factor: ten stones in a row are ten different ones
    const stone = set.getObjectByName(`s${k % STONES}`)?.clone();
    if (!stone) return null;
    stone.name = '';
    // The ten stones stand side by side in the file. Their scale has to stay, it undoes the quantization.
    set.updateMatrixWorld(true);
    stone.position.sub(new THREE.Box3().setFromObject(set.getObjectByName(`s${k % STONES}`)!).getCenter(new THREE.Vector3()));
    const turned = new THREE.Group();
    turned.add(stone);
    const turn = (seed >> i % 5) % 4;
    if (turn & 1) turned.rotateY(Math.PI);
    if (turn & 2) turned.rotateX(Math.PI);
    const g = new THREE.Group();
    g.name = b.name;
    poseMatrix(b, 1).clone().premultiply(base).decompose(g.position, g.quaternion, g.scale);
    g.add(turned);
    out.add(g);
    i++;
  }
  return out;
}
