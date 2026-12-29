import type { PartInstance, SimEvent, SimWorld } from '../../sim/index.ts';
import { CRACKER_FUSE } from '../../sim/parts/knallfrosch.ts';
import type { FuseFire } from '../vfx/index.ts';
import { Cord, FireView } from './_feuer.ts';

/** Firecracker: its fuse burns down into the last fold, then it is gone. */
export class KnallfroschView extends FireView {
  private cord?: Cord;
  private fire!: FuseFire;

  override async load(part: PartInstance): Promise<void> {
    await super.load(part);
    this.fire = this.fx.fuse();
    this.fire.size = 1.1;
    const frosch = this.nodes.get('frosch');
    const c = frosch && this.mesh('schnur', frosch);
    if (c) this.cord = new Cord(c, this.ctx);
  }

  protected show(part: PartInstance, _alpha: number, _dt: number, world: SimWorld): void {
    const st = part.state;
    const { cord, fire } = this;
    const lit = st['lit'] === true;
    fire.on = lit;
    if (!cord) return;
    // it disappears in the paper shortly before the bang
    const p = Math.min(0.97, (1 - (st['rest'] as number) / CRACKER_FUSE) * 1.05);
    cord.soak(world);
    cord.set([p, 1]);
    cord.glow.value = lit ? 1 : 0;
    if (lit) cord.at(p, fire.position);
  }

  override onEvent(e: SimEvent): void {
    if (!this.fx) return;
    if (e.type === 'explode') this.fx.explosion(e.pos);
    if (e.type === 'extinguish') this.fx.hiss(this.fire.position, 0.8); // only water puts it out
  }

  override dispose(): void {
    this.fire?.release();
    super.dispose();
  }
}
