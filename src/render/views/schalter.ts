import * as THREE from 'three/webgpu';
import type { PartInstance, SimEvent, SimWorld } from '../../sim/index.ts';
import { poseMatrix } from '../view.ts';
import { clamp01, StromView } from './strom.ts';

/** Seconds until the lever is back at its stop for the first time, and until it lies still. */
const BACK = 0.2;
const STILL = 0.8;

/**
 * A blow from the wrong side moves nothing in the simulation. So that one sees that it was noticed, the lever springs a
 * little towards the side it can be thrown to and snaps back against its stop.
 */
export class SchalterView extends StromView {
  private since = STILL;
  private swing = 0;

  override onEvent(e: SimEvent, part: PartInstance): void {
    super.onEvent(e, part);
    if (e.type === 'click') this.since = STILL;
    if (e.type !== 'custom') return;
    this.since = 0;
    this.swing = ((10 + 4 * clamp01(e.strength / 1.5)) * Math.PI) / 180;
  }

  override update(part: PartInstance, alpha: number, dt: number, world: SimWorld): void {
    super.update(part, alpha, dt, world);
    if (this.since >= STILL) return;
    this.since += dt;
    const lever = this.nodes.get('hebel');
    if (!lever || this.since >= STILL || part.state['on']) return;
    // One big arc and a few small ones, like something that falls on its stop and bounces.
    const bow = this.swing * Math.exp(-6 * Math.max(0, this.since - BACK / 2)) * Math.abs(Math.sin((Math.PI * this.since) / BACK));
    lever.matrix.copy(poseMatrix(part.bodies.get('hebel')!, alpha)).multiply(_turn.makeRotationZ(-bow)).multiply(this.offsets.get('hebel')!);
  }
}

const _turn = new THREE.Matrix4();
