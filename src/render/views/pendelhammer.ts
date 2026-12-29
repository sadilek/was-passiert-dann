import * as THREE from 'three/webgpu';
import type { PartInstance, SimWorld } from '../../sim/index.ts';
import { noose } from '../rope.ts';
import { reversed, SeilView, Wobble } from './mechanik.ts';

const R = 0.0026;
const EYE: [number, number, number] = [-0.4, 0.0078, 0];
/** Knot at the eyelet and where it leaves it. */
const FOOT = noose(EYE, [0, 1, 0], [0, 0, 1], R, 0.0048);
const NECK = 0.0078 + 0.0048 + 3.2 * R;

/** Hammer held back by baker's twine: wound around the neck of the hammer, tied to an eyelet, held down by a latch. */
export class PendelhammerView extends SeilView {
  protected radius = R;
  private latch!: THREE.Object3D;
  private click = new Wobble(6, 7);
  private open = 0;
  private end = new THREE.Vector3();

  protected override build(part: PartInstance): void {
    this.latch = this.joint('klinke');
    this.ropes({ style: 'garn', radius: R, length: 0.62, smooth: false }, 0.4);
    this.shape(part, 1);
  }

  protected override animate(part: PartInstance, alpha: number, dt: number, world: SimWorld): void {
    super.animate(part, alpha, dt, world);
    // Pushing the plate lifts the hook off the eyelet.
    const lifted = part.state['geloest'] === true && !this.parted;
    if (lifted && !this.open) this.click.kick(9);
    if (!lifted && this.open) this.click.reset();
    this.open = lifted ? Math.min(1, this.open + dt * 14) : 0;
    this.latch.rotation.z = 0.42 * this.open + this.click.step(dt) * 0.35;
  }

  protected override shape(part: PartInstance, alpha: number): void {
    const thread = part.state['faden'] as number[];
    const loose = part.state['cut'] === true;
    // three turns around the brass neck, then towards the thread
    const line: number[] = [];
    const n = 42;
    for (let i = 0; i <= n; i++) {
      const a = -Math.PI * 0.5 - (1 - i / n) * 6 * Math.PI;
      const c = Math.cos(a) * (0.0098 + R);
      const s = Math.sin(a) * (0.0098 + R);
      const v = this.onBody(part, 'hammer', alpha, s, -0.4395 - (i / n) * 3 * 2.05 * R, c);
      line.push(v.x, v.y, v.z);
    }
    const p: number[] = [];
    const segs = thread.length / 3 - 1;
    // A cut thread is as much shorter as the stub at the eyelet is long.
    const keep = loose && this.parted ? segs * (1 - Math.min(0.9, Math.max(0.05, this.parted.at.y / 0.32))) : segs;
    for (let i = 1; i <= segs; i++) {
      const f = Math.min(i, keep);
      const j = Math.min(segs - 1, Math.floor(f));
      const t = f - j;
      for (let k = 0; k < 3; k++) p.push(thread[j * 3 + k]! * (1 - t) + thread[j * 3 + 3 + k]! * t);
      if (i >= keep) break;
    }
    if (!loose) {
      p.length = 0;
      p.push(...reversed(FOOT));
    }
    this.end.fromArray(p, p.length - 3);
    this.main.set([...line, ...p]);
  }

  protected override stubPoints(at: THREE.Vector3): number[] {
    return [EYE[0], NECK, 0, EYE[0], Math.max(NECK + 0.02, at.y), 0];
  }

  protected override stubShape(p: Float32Array): ArrayLike<number> {
    this.fallen!.pin(0, EYE[0], NECK, 0);
    return [...FOOT, ...p];
  }

  protected override looseEnd(): THREE.Vector3 {
    return this.group.localToWorld(this.end.clone());
  }
}
