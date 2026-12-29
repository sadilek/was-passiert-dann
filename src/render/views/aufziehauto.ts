import type * as THREE from 'three/webgpu';
import type { PartInstance } from '../../sim/index.ts';
import { ease } from './strom.ts';
import { MechanikView } from './mechanik.ts';

/** Turns of the key while the spring runs down. */
const KEY_TURNS = 6;

/** Clockwork car: the body follows the simulation, axles and key turn with the way driven and the spring left. */
export class AufziehautoView extends MechanikView {
  override readonly iconYaw = -65;
  private axles: THREE.Group[] = [];
  private key!: THREE.Group;
  private whirr = 0;
  private time = 0;
  private base = 0;

  protected override build(): void {
    this.axles = ['achse1', 'achse2'].map((n) => this.riding(n));
    this.key = this.riding('schluessel');
    this.base = this.key.position.y;
  }

  /** Joint that travels with the body of the car. */
  private riding(name: string): THREE.Group {
    const g = this.joint(name);
    const body = this.nodes.get('karosserie');
    if (body && g.parent) {
      body.updateMatrixWorld(true);
      body.attach(g);
    }
    return g;
  }

  protected override animate(part: PartInstance, _alpha: number, dt: number): void {
    const st = part.state;
    const rad = st['rad'] as number;
    for (const a of this.axles) a.rotation.z = -rad;
    this.key.rotation.y = -(1 - (st['rest'] as number)) * KEY_TURNS * 2 * Math.PI;
    // The clockwork rattles the key a little while it runs.
    this.whirr = ease(this.whirr, st['running'] === true ? 1 : 0, dt, 12);
    this.time += dt;
    this.key.position.y = this.base + Math.sin(this.time * 70) * 0.00025 * this.whirr;
  }
}
