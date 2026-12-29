import * as THREE from 'three/webgpu';
import type { PartInstance, SimEvent, SimWorld } from '../../sim/index.ts';
import { DT } from '../../sim/constants.ts';
import { CANNON } from '../../sim/parts/kanone.ts';
import type { FuseFire } from '../vfx/index.ts';
import { Cord, FireView } from './_feuer.ts';

/** The ball waits this far behind the muzzle, as in the simulation. */
const LOAD = 0.035;

/** Toy cannon: barrel at the chosen angle, burning fuse, recoil. */
export class KanoneView extends FireView {
  private cord?: Cord;
  private fire!: FuseFire;
  private barrel?: THREE.Group;
  private carriage?: THREE.Group;
  private shotAt = -1;
  private tilt = 0;

  override async load(part: PartInstance): Promise<void> {
    await super.load(part);
    this.tilt = THREE.MathUtils.degToRad(Number(this.params['winkel'] ?? 30));
    this.fire = this.fx.fuse();
    for (const w of [0, 15, 30, 45]) {
      const c = this.node(`lunte_${w}`) as THREE.Mesh | undefined;
      if (!c) continue;
      if (w === Number(this.params['winkel'] ?? 30)) this.cord = new Cord(c, this.ctx);
      else c.removeFromParent();
    }
    this.connect(this.cord?.mesh);
    this.carriage = this.pivot(0, 0, 0, this.node('kanone_fest'), ...(this.cord?.meshes ?? []));
    this.barrel = this.pivot(CANNON.pivotX, CANNON.pivotY, 0, this.node('rohr'));
    this.barrel.rotation.z = this.tilt;
    this.carriage.attach(this.barrel);
    // the ball's node sits in the muzzle of the model; its body is measured from its centre
    const ball = this.nodes.get('kugel');
    if (ball) {
      const m = this.offsets.get('kugel')!;
      const c = new THREE.Vector3(CANNON.muzzle - LOAD, 0, 0);
      m.premultiply(_m.makeTranslation(-c.x, -c.y, -c.z));
    }
  }

  protected override reset(): void {
    this.shotAt = -1;
  }

  protected show(part: PartInstance, _alpha: number, _dt: number, world: SimWorld): void {
    const st = part.state;
    const { cord, fire, carriage, barrel } = this;
    const p = 1 - (st['rest'] as number) / CANNON.delay;
    const lit = st['lit'] === true;
    if (cord) {
      cord.soak(world);
      cord.set(st['fired'] ? [] : [p, 1]);
      cord.glow.value = lit ? 1 : 0;
      fire.on = lit;
      if (lit) cord.at(p, fire.position);
    }
    const ball = this.nodes.get('kugel');
    const t = this.shotAt < 0 ? 9 : world.time - this.shotAt;
    // the carriage jumps back, rears up a little and rolls home; the barrel slides in its bearings
    const kick = t < 9 ? Math.min(1, t / 0.035) * Math.exp(-Math.max(0, t - 0.035) * 3.2) : 0;
    const buck = t < 9 ? Math.exp(-t * 9) * Math.sin(Math.min(1, t / 0.03) * 1.57) * Math.cos(t * 26) : 0;
    if (carriage && barrel) {
      carriage.position.x = -0.02 * kick;
      carriage.rotation.z = 0.055 * Math.max(0, buck) * Math.cos(this.tilt);
      const s = 0.011 * (t < 9 ? Math.min(1, t / 0.02) * Math.exp(-Math.max(0, t - 0.02) * 8) : 0);
      barrel.position.set(CANNON.pivotX - Math.cos(this.tilt) * s, CANNON.pivotY - Math.sin(this.tilt) * s, 0);
    }
    if (ball && !st['fired']) {
      this.group.updateMatrix();
      ball.matrix.copy(this.group.matrix).multiply(_m.makeTranslation(
        CANNON.pivotX + Math.cos(this.tilt) * (CANNON.muzzle - LOAD), CANNON.pivotY + Math.sin(this.tilt) * (CANNON.muzzle - LOAD), 0,
      )).multiply(this.offsets.get('kugel')!);
      ball.matrixWorldNeedsUpdate = true;
    }
  }

  override onEvent(e: SimEvent): void {
    if (e.type === 'extinguish' && this.fx && this.fire) this.fx.hiss(this.fire.position, 0.8); // only water puts it out
    if (e.type !== 'launch' || !this.fx) return;
    this.shotAt = e.tick * DT;
    const dir = new THREE.Vector3(Math.cos(this.tilt), Math.sin(this.tilt), 0).applyQuaternion(this.group.quaternion);
    this.fx.muzzle(e.pos, dir);
    // and a jet out of the touch hole
    const vent = this.toWorld(CANNON.pivotX - 0.0475 * Math.cos(this.tilt) - 0.042 * Math.sin(this.tilt), CANNON.pivotY - 0.0475 * Math.sin(this.tilt) + 0.042 * Math.cos(this.tilt), 0);
    this.fx.sparks(vent, { count: 26, speed: 1.8, spread: 0.12, life: 0.35 });
    this.fx.wisp(vent, { count: 8, seconds: 0.35, size: 0.07, opacity: 0.4 });
    this.ctx.shake(e.pos, 0.35);
  }

  override dispose(): void {
    this.fire?.release();
    super.dispose();
  }
}
const _m = new THREE.Matrix4();
