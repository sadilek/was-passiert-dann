import * as THREE from 'three/webgpu';
import type { PartInstance, SimEvent } from '../../sim/index.ts';
import { Copies } from '../moving.ts';
import { MechanikView } from './mechanik.ts';

/** Same numbers as in pipeline/parts/b_boxhandschuh.py. */
const L = 0.0835;
const Y = 0.067;
/** Ends of the lazy tongs: at the back wall of the box, and behind the glove (relative to its body). */
const BACK = -0.0615;
const GLOVE = -0.0195;
const CELLS = 5;
/** Two tongs side by side, their crossing bars lie in neighbouring planes. */
const PLANES = [-0.0230, -0.0205, 0.0205, 0.0230];

/** Glove on lazy tongs: ten crossing pairs of bars stretch from the box to the glove. */
export class BoxhandschuhView extends MechanikView {
  /** The open side of the box towards the viewer. */
  override readonly iconYaw = -65;
  private bars: Copies | null = null;
  private rods: Copies | null = null;

  protected override build(part: PartInstance): void {
    const make = (name: string, n: number): Copies | null => {
      const joint = this.joint(name);
      let mesh: THREE.Mesh | null = null;
      joint.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) mesh ??= o as THREE.Mesh;
      });
      if (!mesh) return null;
      const c = new Copies(mesh, joint, n);
      this.group.add(c.mesh);
      return c;
    };
    this.bars = make('lenker', CELLS * 4);
    this.rods = make('stange', CELLS * 3 + 2);
    this.animate(part, 1);
  }

  protected override event(e: SimEvent, part: PartInstance): void {
    if (e.type !== 'impact' || part.state['fired'] !== true || e.strength < 0.8) return;
    this.fx.dust(e.pos, Math.min(0.35, e.strength * 0.1), 0.02);
  }

  protected override animate(part: PartInstance, alpha: number): void {
    if (!this.bars || !this.rods) return;
    const end = this.onBody(part, 'handschuh', alpha, GLOVE, 0, 0);
    const cell = (end.x - BACK) / CELLS;
    const h = Math.sqrt(Math.max(1e-6, L * L - cell * cell));
    const angle = Math.atan2(h, cell);
    let bar = 0;
    let rod = 0;
    for (let i = 0; i < CELLS; i++) {
      const x = BACK + (i + 0.5) * cell;
      PLANES.forEach((z, k) => this.bars!.set(bar++, _m.makeRotationZ(k % 3 === 0 ? angle : -angle).setPosition(x, Y, z)));
      this.rods.set(rod++, _m.makeTranslation(x, Y, 0));
    }
    for (let i = 0; i <= CELLS; i++) for (const s of [-1, 1]) this.rods.set(rod++, _m.makeTranslation(BACK + i * cell, Y + (s * h) / 2, 0));
    this.bars.commit();
    this.rods.commit();
  }

  override dispose(): void {
    this.bars?.dispose();
    this.rods?.dispose();
    super.dispose();
  }
}
const _m = new THREE.Matrix4();
