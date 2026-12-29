import * as THREE from 'three/webgpu';
import type { PartInstance, SimWorld } from '../../sim/index.ts';
import { effectSprite, makeGlow, markEffect, ORDER } from '../engine-materials.ts';
import type { Glow } from '../engine-materials.ts';
import type { EffectLight } from '../engine-lights.ts';
import { T } from '../engine-tsl.ts';
import type { N } from '../engine-tsl.ts';
import { ease, ramp, StromView } from './strom.ts';

/** Way of the lever from "down" to "up", metres. */
const LEVER = 0.098;

/** Glowing wires, bread that turns to toast, lever that jumps up with it, a little steam afterwards. */
export class ToasterView extends StromView {
  private wires: Glow[] = [];
  private light: EffectLight | null = null;
  private lever = new THREE.Group();
  private steam: THREE.Sprite | null = null;
  private heat = 0;
  private up = 0;
  private speed = 0;
  private brown = T.uniform(0);
  private born = T.uniform(-100);

  override async load(part: PartInstance): Promise<void> {
    await super.load(part);
    this.wires = this.meshes('glut').map((m) => makeGlow(m, 0xff4710));
    for (const m of this.meshes('glut')) this.own(m);
    this.lever = this.joint('hebel');
    this.joint('waehler').rotation.z = part.params['wurf'] === 'vorn' ? THREE.MathUtils.degToRad(-55) : 0;
    this.nodes.get('toast')?.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const m = this.own(mesh) as N;
      if (!m.map) return;
      const done = T.texture(m.map, T.uv());
      // The crumb faces are pale before toasting and brown from the middle outwards; the crust stays as it is.
      const crumb = T.normalLocal.z.abs().smoothstep(0.55, 0.85);
      const tone = done.rgb.dot(T.vec3(0.4, 0.5, 0.1));
      const pale = T.vec3(0.8, 0.62, 0.37).mul(tone.mul(1.6).add(0.45).min(1.05));
      m.colorNode = T.mix(done.rgb, pale, crumb.mul(this.brown.oneMinus()));
    });
    if (!this.ctx.preview) this.light = this.ctx.lights.acquire({ color: 0xff6a26, intensity: 0, range: 0.7 });
    this.steam = this.makeSteam();
    this.group.add(this.steam);
  }

  private makeSteam(): THREE.Sprite {
    const id = T.instanceIndex.toFloat();
    const age = this.ctx.time.sub(this.born);
    const life = age.mul(0.42).sub(T.hash(id).mul(1.1));
    const on = life.greaterThan(0).and(life.lessThan(1)).select(1, 0);
    const t = life.clamp(0, 1);
    const x = T.hash(id.add(7)).sub(0.5).mul(0.2);
    const z = T.hash(id.add(13)).sub(0.5).mul(0.05);
    const drift = T.sin(t.mul(5).add(id)).mul(0.012).mul(t);
    const puff = T.uv().sub(0.5).length().smoothstep(0.5, 0.05);
    const s = T.varying(t.smoothstep(0, 0.2).mul(t.oneMinus()).mul(on));
    const n = T.mx_noise_float(T.vec3(T.uv().mul(2.5), T.varying(t.mul(2).add(id.mul(3.7))))).mul(0.5).add(0.6);
    const m = effectSprite({
      color: T.vec3(0.5, 0.49, 0.47), additive: false, soft: 0.03, opacity: puff.mul(n).mul(s).mul(0.16),
      position: T.vec3(x.add(drift), t.mul(0.17), z), scale: t.mul(0.07).add(0.03),
    });
    this.owned.push(m);
    const sprite = new THREE.Sprite(m);
    sprite.count = Math.round(14 * this.ctx.detail());
    sprite.frustumCulled = false;
    sprite.renderOrder = ORDER.smoke;
    sprite.position.y = 0.22;
    sprite.visible = false;
    return markEffect(sprite);
  }

  override update(part: PartInstance, alpha: number, dt: number, world: SimWorld): void {
    super.update(part, alpha, dt, world);
    const { heating, popped, rest } = part.state as { heating: boolean; popped: boolean; rest: number };
    this.heat = ease(this.heat, heating ? 1 : 0, dt, heating ? 2.2 : 1.6);
    const red = this.heat * this.heat;
    for (const w of this.wires) {
      w.strength = 22 * red;
      w.color.setHSL(0.018 + 0.03 * red, 1, 0.5);
    }
    if (this.light) {
      this.light.position.set(0, 0.17, 0.02).applyQuaternion(this.group.quaternion).add(this.group.position);
      this.light.intensity = 0.2 * red;
    }
    this.brown.value = popped ? 1 : heating ? ramp(2 - rest, 0.3, 2) : 0;
    // The lever snaps up with the toast and rings out; back in the build phase it is simply down again.
    if (!popped) this.up = this.speed = 0;
    else {
      const h = Math.min(dt, 0.02);
      this.speed += ((1 - this.up) * 2600 - this.speed * 34) * h;
      this.up += this.speed * h;
      if (world.tick === 0 || dt === 0) this.up = Math.max(this.up, 0);
    }
    this.lever.position.y = this.restY + LEVER * this.up;
    if (this.steam) this.steam.visible = popped && this.ctx.now() - (this.born.value as number) < 6;
    if (popped && !this.wasPopped) this.born.value = this.ctx.now();
    this.wasPopped = popped;
  }
  private wasPopped = false;
  private get restY(): number {
    return (this.lever.userData['y'] ??= this.lever.position.y) as number;
  }

  protected override lit(_key: 'channel' | 'ausgang', part: PartInstance): boolean {
    return part.state['heating'] === true;
  }

  override dispose(): void {
    this.light?.release();
    super.dispose();
  }
}
