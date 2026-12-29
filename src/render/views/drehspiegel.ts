import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as THREE from 'three/webgpu';
import { qYaw } from '../../sim/math.ts';
import type { BodyRef, PartInstance, SimWorld } from '../../sim/index.ts';
import { markEffect, ORDER } from '../engine-materials.ts';
import { T } from '../engine-tsl.ts';
import { beamGeometry, beamMaterial } from './laser.ts';
import { Mirror } from './spiegel.ts';
import { StromView } from './strom.ts';

/** As in pipeline/parts/c_drehspiegel.py. */
const GLASS = { half: 0.075, y0: 0.084, y1: 0.166 };
/** Dashes of the beam to come: length, distance from one to the next, and how many a beam can have at most. */
const DASH = { length: 0.03, pitch: 0.05, count: 120 };
/** Beams that can meet one mirror at the same time and be shown. */
const BEAMS = 2;
const QUARTER = qYaw(90);
const X = new THREE.Vector3(1, 0, 0);

/** Parts whose `channel` is the circuit they switch on. Others say so with `ausgang`. */
const SOURCES = ['schalter', 'druckplatte', 'fotozelle', 'hoerrohr'];

/** The mirrors that a pulse turns together with this one. Without a source in the circuit only a knock turns it, and only it. */
function companions(part: PartInstance, world: SimWorld): BodyRef[] {
  const { channel } = part.params;
  const all = [...world.parts.values()];
  if (!all.some((p) => p.params['ausgang'] === channel || (SOURCES.includes(p.def.id) && p.params['channel'] === channel))) return [];
  return all.filter((p) => p !== part && p.def.id === part.def.id && p.params['channel'] === channel).map((p) => p.bodies.get('spiegel')!);
}

/**
 * The body `spiegel` turns by itself; here it only gets its mirror picture. The jewels shine while the circuit is live.
 * While the player builds and has selected it, pale dashes show where the beam goes after the next quarter turn.
 */
export class DrehspiegelView extends StromView {
  override readonly iconYaw = -60;
  private mirror: Mirror | null = null;
  private next: THREE.Mesh[] = [];
  private power = T.uniform(0.3);
  /** Every change of the table makes a new world, so one question per world will do. */
  private asked: SimWorld | null = null;

  override async load(part: PartInstance): Promise<void> {
    await super.load(part);
    if (!this.ctx.preview) this.prepareNext();
    const node = this.nodes.get('spiegel');
    if (!node) return;
    // The node of a compressed model may be scaled, so the pose of the body gets an object of its own.
    const anchor = new THREE.Group();
    anchor.position.copy(this.group.position);
    anchor.quaternion.copy(this.group.quaternion);
    node.attach(anchor);
    node.updateMatrixWorld(true);
    this.mirror = new Mirror(this.ctx, [node], anchor, GLASS);
  }

  private prepareNext(): void {
    const material = beamMaterial(this.ctx.time, this.power);
    this.owned.push(material);
    const dashes = Array.from({ length: DASH.count }, (_, i) => beamGeometry(DASH.length, DASH.pitch * i + DASH.pitch - DASH.length));
    const all = mergeGeometries(dashes);
    for (let i = 0; i < BEAMS; i++) {
      // Each its own geometry, because each has a length of its own.
      const mesh = new THREE.Mesh(i ? all.clone() : all, material);
      mesh.name = 'Strahl danach';
      mesh.renderOrder = ORDER.fire;
      mesh.visible = false;
      this.next.push(mesh);
      this.ctx.scene.add(markEffect(mesh));
    }
  }

  override update(part: PartInstance, alpha: number, dt: number, world: SimWorld): void {
    super.update(part, alpha, dt, world);
    this.mirror?.update();
    this.showNext(part, world);
  }

  private showNext(part: PartInstance, world: SimWorld): void {
    if (!this.chosen || world.tick > 0) {
      this.asked = null;
      for (const m of this.next) m.visible = false;
      return;
    }
    if (this.asked !== world) {
      this.asked = world;
      const pieces = world.aimTurned(part.bodies.get('spiegel')!, QUARTER, companions(part, world));
      this.next.forEach((m, i) => {
        const [a, b] = pieces[i] ?? [];
        const length = a && b ? _a.copy(a as THREE.Vector3).distanceTo(_b.copy(b as THREE.Vector3)) : 0;
        const dashes = Math.min(DASH.count, Math.round(length / DASH.pitch));
        m.geometry.setDrawRange(0, (m.geometry.index!.count / DASH.count) * dashes);
        if (!dashes) return;
        // Stretched a little, so that the last dash ends at the obstacle: next to the mirror there may be room for only three.
        m.scale.x = length / (dashes * DASH.pitch);
        m.position.copy(_a);
        m.quaternion.setFromUnitVectors(X, _b.sub(_a).normalize());
      });
    }
    // Every time anew: while a level is prepared, everything is made visible once.
    for (const m of this.next) m.visible = m.geometry.drawRange.count > 0;
  }

  override objects(): THREE.Object3D[] {
    return [...super.objects(), ...this.next];
  }

  override dispose(): void {
    this.mirror?.dispose();
    for (const m of this.next) {
      m.removeFromParent();
      m.geometry.dispose();
    }
    super.dispose();
  }
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
