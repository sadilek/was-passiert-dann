import * as THREE from 'three/webgpu';
import type { PartInstance, SimEvent, SimWorld } from '../../sim/index.ts';
import type { FuseFire } from '../vfx/index.ts';
import { restOf } from './_anschluss.ts';
import { Cord, FireView } from './_feuer.ts';
import { ChalkRim, fadeChalk } from './_schnur.ts';

const MAX_FIRES = 6;

/** Fuse cord, straight and curved: up to six flames eat it from any side. */
export class ZuendschnurView extends FireView {
  private cord?: Cord;
  private rim?: ChalkRim;
  private fires: FuseFire[] = [];

  override modelFile(): string {
    return this.partId === 'zuendschnurkurve' ? `zuendschnurkurve_${this.params['richtung'] === 'rechts' ? 'rechts' : 'links'}` : 'zuendschnur';
  }

  override async load(part: PartInstance): Promise<void> {
    await super.load(part);
    const m = this.mesh('schnur');
    if (m) this.cord = new Cord(m, this.ctx);
    const { cord } = this;
    if (cord && !this.ctx.preview) {
      this.rim = new ChalkRim().lay(Array.from({ length: 33 }, (_, i) => this.group.worldToLocal(cord.at(i / 32, new THREE.Vector3()))));
      this.group.add(this.rim.mesh);
    }
    this.connect(m);
    this.fires = Array.from({ length: MAX_FIRES }, () => this.fx.fuse());
  }

  protected show(part: PartInstance, _alpha: number, dt: number, world: SimWorld): void {
    const { cord, fires } = this;
    if (!cord) return;
    fadeChalk(world);
    const rest = restOf(part);
    cord.soak(world);
    cord.set(rest);
    // A cord only ever ends in the middle where it burns, or where a flame has died in the water.
    const wet = part.state['nass'] as number[];
    const out = (s: number, way: 1 | -1): boolean => wet.some((a, i) => i % 2 === 0 && s + way * 0.004 > a && s + way * 0.004 < wet[i + 1]!);
    const burning = rest.filter((s, i) => s > 1e-6 && s < 1 - 1e-6 && !out(s, i % 2 ? -1 : 1));
    const g = cord.glow;
    g.value = burning.length ? 1 : (g.value as number) * Math.exp(-dt * 3);
    // the flames in the list may change places when two of them meet: every fire keeps the one closest to it
    const free = new Set(fires);
    for (const s of burning) {
      cord.at(s, _p);
      let best: FuseFire | undefined;
      let d = Infinity;
      for (const f of free) {
        const e = f.on ? f.position.distanceToSquared(_p) : 1e-4;
        if (e < d) [best, d] = [f, e];
      }
      if (!best) break;
      free.delete(best);
      best.on = true;
      best.position.copy(_p);
    }
    for (const f of free) f.on = false;
  }

  override onEvent(e: SimEvent): void {
    if (e.type === 'extinguish' && e.data?.['nass'] && this.fx) this.fx.hiss(_p.set(e.pos.x, e.pos.y + 0.004, e.pos.z), 0.8);
  }

  override dispose(): void {
    for (const f of this.fires) f.release();
    this.rim?.mesh.geometry.dispose();
    super.dispose();
  }
}

const _p = new THREE.Vector3();
