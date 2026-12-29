import * as THREE from 'three/webgpu';
import type { PartInstance, SimEvent } from '../../sim/index.ts';
import { MechanikView, Wobble } from './mechanik.ts';

/** Desk bell: the dome rocks on its bolt away from the blow, the clapper swings against it, the plunger hops. */
export class GlockeView extends MechanikView {
  private dome!: THREE.Object3D;
  private clapper!: THREE.Object3D;
  private knob!: THREE.Object3D;
  private height = 0;
  private rock = new Wobble(7.5, 2.1);
  private roll = new Wobble(8.3, 2.3);
  private swing = new Wobble(3.1, 1.5);
  private hop = new Wobble(13, 9);
  private axis = new THREE.Vector3(0, 0, 1);
  private cross = new THREE.Vector3(1, 0, 0);

  protected override build(): void {
    this.dome = this.joint('kuppel');
    this.clapper = this.joint('kloeppel');
    this.knob = this.joint('knopf');
    this.height = this.knob.position.y;
  }

  protected override event(e: SimEvent): void {
    if (e.type !== 'ring') return;
    const p = this.local(e.pos);
    const f = Math.min(1, 0.35 + e.strength * 0.5);
    const l = Math.hypot(p.x, p.z);
    if (l > 0.004) {
      // Tilt axis lies across the direction of the blow.
      this.cross.set(p.x / l, 0, p.z / l);
      this.axis.set(-p.z / l, 0, p.x / l);
      this.rock.kick(2.4 * f);
      this.roll.kick(0.7 * f);
    }
    this.swing.kick(3.4 * f);
    this.hop.kick(-0.12 * f);
  }

  protected override animate(part: PartInstance, _alpha: number, dt: number): void {
    if (part.state['hits'] === 0) for (const w of [this.rock, this.roll, this.swing, this.hop]) w.reset();
    this.dome.quaternion.setFromAxisAngle(this.axis, this.rock.step(dt)).multiply(_q.setFromAxisAngle(this.cross, this.roll.step(dt)));
    this.clapper.quaternion.setFromAxisAngle(this.axis, -this.swing.step(dt));
    this.knob.position.y = this.height + Math.min(0, Math.max(-0.0015, this.hop.step(dt)));
  }
}
const _q = new THREE.Quaternion();
