import * as THREE from 'three/webgpu';
import type { PartInstance, SimEvent, SimWorld } from '../../sim/index.ts';
import { TABLE } from '../../sim/constants.ts';
import { effectMaterial, makeGlass, markEffect } from '../engine-materials.ts';
import { T } from '../engine-tsl.ts';
import type { N } from '../engine-tsl.ts';
import { Dice } from '../vfx/index.ts';
import { FireView } from './_feuer.ts';

const H = 0.05;
/** Seconds in which the last, hollowed rest collapses once nothing holds it any more. */
const COLLAPSE = 0.22;
/** Radius of the puddle that a whole block leaves. */
const PUDDLE = 0.125;

/**
 * Block of ice: refracts what is behind it, shows cracks, bubbles and a cloudy heart inside, and a daisy that somebody
 * froze into it. Melting makes it wet, clear, round and narrow; a puddle spreads, and the daisy is left lying in it.
 */
export class EisblockView extends FireView {
  private melt = T.uniform(0);
  /** Current measures along its own axes as shares of the whole block, and its middle. */
  private share = T.uniform(new THREE.Vector3(1, 1, 1));
  private mid = T.uniform(new THREE.Vector3(0, H, 0));
  /** The same measures as it stands on the table: across, up, across. */
  private stood = T.uniform(new THREE.Vector3(1, 1, 1));
  /** Turns the axis that points up while it melts to +Y, and back. The identity as long as it has not fallen over. */
  private turn = T.uniform(new THREE.Matrix3());
  private back = T.uniform(new THREE.Matrix3());
  private up = 'y';
  private wet = T.uniform(0);
  private pool = T.uniform(0);
  private seed = T.uniform(0);
  private ice?: THREE.Mesh;
  private flower?: THREE.Object3D;
  private flowerRest = new THREE.Matrix4();
  private puddle!: THREE.Mesh;
  private shadow?: THREE.Mesh;
  /** The place on which the block stands, upright, in world space. What it leaves on the table belongs to `wetSpot`. */
  private ground = new THREE.Object3D();
  private wetSpot = new THREE.Object3D();
  private materials: THREE.Material[] = [];
  private doneFor = -1;
  private owed = 0;
  private before = 0;
  private dice = new Dice(5);

  override async load(part: PartInstance): Promise<void> {
    await super.load(part);
    this.seed.value = ((part.pos.x * 7.31 + part.pos.z * 3.77 + part.pos.y * 5.1) % 1 + 1) % 1;
    const mesh = this.nodes.get('eis') as THREE.Mesh | undefined;
    if (mesh?.isMesh) {
      this.ice = mesh;
      mesh.material = this.iceMaterial();
      mesh.castShadow = false;
      mesh.receiveShadow = false;
    }
    const flower = this.node('bluete');
    if (flower && mesh) {
      // It moves with the block, but does not shrink with it: a node of its own, placed in show().
      this.flower = flower;
      flower.updateMatrix();
      this.flowerRest.copy(flower.matrix);
      flower.matrixAutoUpdate = false;
      flower.removeFromParent();
      this.ctx.scene.add(flower);
      flower.traverse((o) => (o.receiveShadow = true));
    }
    this.puddle = new THREE.Mesh(disc(144, 18), this.waterMaterial());
    this.puddle.name = 'Pfütze';
    this.puddle.receiveShadow = false;
    this.puddle.castShadow = false;
    this.puddle.frustumCulled = false;
    this.puddle.renderOrder = -1;
    for (const o of [this.ground, this.wetSpot]) {
      o.matrixAutoUpdate = false;
      this.group.add(o);
    }
    this.wetSpot.add(this.puddle);
    if (!this.ctx.preview) {
      this.shadow = this.shade();
      this.ground.add(this.shadow);
    }
  }

  // --- materials -------------------------------------------------------------------------------------------------------

  private iceMaterial(): THREE.Material {
    // Vertices are compressed; metres in the block's own space = offset · geometry
    // Rounded: the last digits depend on where the block stands, and every new number would be a new shader.
    const e = this.offsets.get('eis')!.elements.map((v) => Number(v.toFixed(5)));
    const s = e[0]!;
    const move = T.vec3(e[12]!, e[13]!, e[14]!);
    const p0 = T.positionGeometry.mul(s).add(move);
    const { melt, share, mid, turn, back, seed } = this;
    const middle = T.vec3(0, H, 0);
    // melting: rounder, waisted where the flame was, furrowed by the running water; all this around the axis that points up
    const stood = turn.mul(p0.sub(middle)).add(middle);
    const n0 = turn.mul(T.normalGeometry);
    const up = stood.y.div(2 * H);
    const flat = T.vec2(stood.x, stood.z);
    const round = flat.div(flat.length().max(0.001)).mul(H * 1.02).mul(flat.length().div(H).min(1));
    const blend = melt.mul(0.75);
    let xz = T.mix(flat, round, blend);
    const furrow = T.mx_noise_float(T.vec3(stood.x.mul(95), stood.y.mul(14).add(seed.mul(30)), stood.z.mul(95)));
    const waist = T.sin(up.mul(Math.PI)).mul(melt).mul(0.13).oneMinus();
    xz = xz.mul(waist).mul(furrow.mul(melt).mul(0.10).add(1));
    const wave = T.mx_noise_float(T.vec3(stood.x.mul(45), seed.mul(9), stood.z.mul(45))).mul(melt).mul(0.0022).mul(up);
    const upward = back.mul(T.vec3(0, 1, 0));
    const shaped = back.mul(T.vec3(xz.x, stood.y.sub(H), xz.y)).mul(share).add(mid).sub(upward.mul(wave.max(0)));
    const m = makeGlass({ ior: 1.31, thickness: 0.055, roughness: 0.03, color: 0xb7dcea, tint: 0.55 });
    m.name = 'Eis';
    const g = m as N;
    g.positionNode = shaped.sub(move).div(s);
    const side = T.vec3(flat.x, 0, flat.y).normalize();
    const nRound = back.mul(T.mix(n0, side.mul(T.sqrt(n0.y.mul(n0.y).oneMinus().max(0))).add(T.vec3(0, n0.y, 0)), blend)).normalize();
    const vP = T.varying(shaped);
    const vN = T.varying(nRound);

    // --- surface: dull with hoarfrost while it is cold, wet and clear once it melts
    const q = vP.add(seed.mul(3));
    const ripple = T.mx_noise_vec3(q.mul(T.vec3(52, 30, 52))).mul(0.10).add(T.mx_noise_vec3(q.mul(170)).mul(0.035));
    const { wet } = this;
    const frost = T.mx_fractal_noise_float(q.mul(42), 3).mul(0.5).add(0.5).add(vP.y.div(2 * H).sub(0.5).mul(0.25)).smoothstep(0.46, 0.86).mul(wet.oneMinus());
    const nLocal = vN.add(ripple).add(T.mx_noise_vec3(q.mul(900)).mul(0.03).mul(frost)).normalize();
    g.normalNode = T.transformNormalToView(nLocal);
    g.roughnessNode = T.mix(T.float(0.035), T.float(0.34), frost);

    // --- inside: follow the refracted ray through the block
    const inverse = T.uniform(new THREE.Matrix4());
    const own = new THREE.Matrix4();
    inverse.onObjectUpdate(({ object }: { object: THREE.Object3D }) => own.copy(object.matrixWorld).multiply(_o.copy(this.offsets.get('eis')!).invert()).invert());
    const eye = T.varying(inverse.mul(T.vec4(T.cameraPosition, 1)).xyz);
    const view = vP.sub(eye).normalize();
    const d = T.refract(view, nLocal, 1 / 1.31).toVar();
    const half = share.mul(H);
    const o = vP.sub(mid).toVar();
    const far = half.mul(d.sign()).sub(o).div(d.abs().max(1e-4).mul(d.sign())).toVar();
    /** Way through the ice in metres. */
    const end = far.x.min(far.y).min(far.z).clamp(0, 0.17).toVar();
    const inner = T.Fn(() => {
      const shift = T.vec3(seed.mul(5.3), seed.mul(2.1), seed.mul(8.7)).toVar();
      const milk = T.float(0).toVar();
      // cloudy foot: fine bubbles that the freezing water pushed ahead of it, drawn out into threads
      const steps = 7;
      const len = end.div(steps).toVar();
      const jit = T.interleavedGradientNoise(T.screenCoordinate.xy);
      T.Loop({ start: T.int(0), end: T.int(steps), type: 'int', condition: '<' }, ({ i }: { i: N }) => {
        const c = o.add(d.mul(len.mul(T.float(i).add(jit)))).toVar();
        const b = c.div(H);
        const heart = T.vec3(b.x.mul(1.1), b.y.add(0.72).mul(0.95), b.z.mul(1.1)).length().smoothstep(0.9, 0.1);
        const thread = T.mx_noise_float(T.vec3(b.x.mul(8), b.y.mul(1.7), b.z.mul(8)).add(shift)).mul(0.5).add(0.5);
        milk.addAssign(heart.mul(thread.pow(3)).mul(len).mul(60));
      });
      // cracks: a few curved sheets that light up where the ray grazes them
      const sheets: [number, number, number, number, number][] = [
        [0.82, 0.31, 0.48, 0.019, 1.0], [-0.42, 0.25, 0.87, -0.024, 0.8], [-0.77, 0.52, -0.37, 0.026, 0.9],
      ];
      for (const [a, b, c, w, k] of sheets) {
        const nrm = T.vec3(a, b, c).normalize();
        const bent = T.mx_noise_float(o.mul(19).add(d.mul(0.9)).add(shift).add(w * 90)).mul(0.010);
        const dn = d.dot(nrm);
        const t = T.float(w).add(bent).sub(o.dot(nrm)).div(dn.abs().max(0.05).mul(dn.sign()));
        const hit = o.add(d.mul(t));
        const inside = t.greaterThan(0.002).and(t.lessThan(end.sub(0.001))).select(T.float(1), T.float(0));
        const field = T.mx_noise_float(hit.mul(17).add(shift).add(w * 50)).sub(0.10);
        const patch = field.smoothstep(0.0, 0.20);
        const grain = T.mx_noise_float(hit.mul(T.vec3(140, 60, 140)).add(shift)).mul(0.5).add(0.5);
        const graze = dn.abs().oneMinus().pow(3).mul(0.9).add(0.15);
        milk.addAssign(inside.mul(patch.mul(graze).mul(grain.mul(0.9).add(0.35)).add(field.abs().smoothstep(0.014, 0.0).mul(0.22))).mul(k));
      }
      // round bubbles on a loose grid
      for (const [scale, depth] of [[95, 0.3], [150, 0.55]] as const) {
        const c = o.add(d.mul(end.mul(depth))).mul(scale).add(shift.mul(4)).add(depth * 9).toVar();
        const cell = c.floor();
        const h = T.hash(cell.x.add(cell.y.mul(57)).add(cell.z.mul(131)));
        const r = c.fract().sub(0.5).sub(h.sub(0.5).mul(0.3)).length();
        const big = h.fract().mul(0.24).add(0.04);
        const ring = r.div(big).smoothstep(1.02, 0.9).mul(r.div(big).smoothstep(0.55, 1.0).mul(0.8).add(0.10));
        milk.addAssign(T.hash(cell.x.mul(3).add(cell.y.mul(17)).add(cell.z.mul(71))).lessThan(0.45).select(T.float(1), T.float(0)).mul(ring).mul(1.0));
      }
      return milk.min(2.6);
    })();
    const white = T.exp(inner.mul(T.mix(T.float(1), T.float(0.62), melt)).negate()).oneMinus().add(frost.mul(0.24)).clamp(0, 0.92).toVar();
    // --- far side: most rays do not get out there, the back faces are mirrors that show the room
    const wall = T.vec3(far.x.lessThanEqual(end).select(d.x.sign(), 0), far.y.lessThanEqual(end).select(d.y.sign(), 0), far.z.lessThanEqual(end).select(d.z.sign(), 0)).negate().normalize().toVar();
    const exit = o.add(d.mul(end));
    const uneven = T.mx_noise_vec3(exit.add(seed).mul(60)).mul(0.13);
    const nBack = wall.add(uneven).normalize();
    const cos = d.dot(nBack).negate();
    const mirror = cos.mul(cos).oneMinus().mul(1.31 * 1.31).smoothstep(0.86, 1.02).mul(wall.dot(upward).greaterThan(0.5).select(T.float(0.42), T.float(1))).toVar(); // the wet foot clings to the table
    const env = (this.ctx.scene as N).environmentNode?.env;
    g.colorNode = T.mix(T.vec3(1), T.vec3(0.90, 0.955, 1.0), white);
    g.transmissionNode = white.oneMinus().mul(mirror.mul(0.92).oneMinus()).mul(env ? 1 : 0.72); // in the studio of the icons there is nothing behind it to look at
    g.thicknessNode = end.mul(0.62).div(s);
    m.attenuationDistance = 0.22 / s;
    const dir = T.modelWorldMatrix.mul(T.vec4(T.reflect(d, nBack), 0)).xyz.normalize();
    if (!env) {
      const box = dir.dot(T.vec3(-0.62, 0.55, 0.56)).smoothstep(0.55, 0.9).mul(1.5).add(dir.dot(T.vec3(0.93, 0.35, 0.1)).smoothstep(0.8, 0.95));
      g.emissiveNode = T.vec3(0.48, 0.76, 0.95).mul(box.add(dir.y.mul(0.12).add(0.2))).mul(mirror.mul(0.85).add(0.1));
    } else {
      const room = env.pmrem.context({ getUV: () => dir, getTextureLevel: () => T.float(0.12) }).mul(env.intensity).mul(env.table.at(T.positionWorld));
      // colour is a metal-free white: keep the diffuse part of the mirror black
      g.colorNode = g.colorNode.mul(T.mix(T.float(1), white, mirror.mul(0.92)));
      g.emissiveNode = room.mul(T.vec3(0.90, 0.97, 1)).mul(mirror).mul(white.oneMinus()).mul(0.9);
    }
    this.materials.push(m);
    return m;
  }

  /** Soft shadow on the table with the light that the ice lets through. */
  private shade(): THREE.Mesh {
    const env = (this.ctx.scene as N).environmentNode?.env;
    const size = this.stood;
    const w = T.positionWorld;
    const inverse = T.uniform(new THREE.Matrix4());
    const own = new THREE.Matrix4();
    inverse.onObjectUpdate(({ object }: { object: THREE.Object3D }) => own.copy(object.matrixWorld).invert());
    const p = inverse.mul(T.vec4(w, 1)).xyz;
    const half = size.mul(H);
    const gap = T.vec2(p.x.abs().sub(half.x), p.z.abs().sub(half.z)).max(0).length();
    let dark = T.exp(gap.mul(-105)).mul(0.42);
    if (env?.key) {
      const l = inverse.mul(T.vec4(env.key.directionTo(w), 0)).xyz.normalize();
      const o = p.sub(T.vec3(0, half.y, 0));
      const inv = T.vec3(1).div(l.abs().max(1e-4).mul(l.sign()));
      const a = half.negate().sub(o).mul(inv);
      const b = half.sub(o).mul(inv);
      const way = a.max(b).x.min(a.max(b).y).min(a.max(b).z).sub(a.min(b).x.max(a.min(b).y).max(a.min(b).z).max(0)).max(0);
      const through = T.mx_noise_float(T.vec3(p.x.mul(34), size.x.mul(6), p.z.mul(34))).mul(0.5).add(0.5);
      const shadow = way.smoothstep(0, 0.035).mul(T.mix(T.float(0.62), T.float(0.22), way.smoothstep(0.02, 0.075).mul(through.mul(0.8).add(0.4)).min(1)));
      dark = dark.max(shadow.mul(env.key.hard(w)));
    }
    const mat = effectMaterial({ color: T.vec3(0.012, 0.009, 0.007), opacity: dark.mul(size.y.smoothstep(0.03, 0.4)), additive: false, soft: 0 });
    mat.name = 'Eisschatten';
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42).rotateX(-Math.PI / 2), mat);
    mesh.position.y = 0.0003;
    mesh.renderOrder = -2;
    markEffect(mesh);
    this.materials.push(mat);
    return mesh;
  }

  /** Flat drop: steep rim, held together by surface tension, spreading unevenly. */
  private waterMaterial(): THREE.Material {
    const m = makeGlass({ ior: 1.33, thickness: 0.003, roughness: 0.02, color: 0x2a2018, tint: 0.0254 }); // wet wood is darker
    m.name = 'Schmelzwasser';
    const g = m as N;
    const { pool, seed } = this;
    const p = T.positionGeometry; // x, z on the unit disc
    const r = T.vec2(p.x, p.z).length();
    const dir = T.vec2(p.x, p.z).div(r.max(1e-4));
    const lobes = T.mx_noise_float(T.vec3(dir.x.mul(1.15), dir.y.mul(1.15), seed.mul(40))).mul(0.24)
      .add(T.mx_noise_float(T.vec3(dir.x.mul(3.1), dir.y.mul(3.1), seed.mul(70))).mul(0.12)).add(1);
    const R = pool.mul(lobes).max(1e-5);
    const rim = T.float(0.0042); // width of the steep rim
    const toRim = R.mul(r.oneMinus());
    const x = toRim.div(rim).clamp(0, 1);
    const tall = T.float(0.0019).mul(pool.mul(28).min(1));
    const height = tall.mul(x.oneMinus().pow(2).oneMinus().max(0).sqrt());
    const slope = tall.div(rim).mul(x.oneMinus()).div(x.oneMinus().pow(2).oneMinus().max(0.02).sqrt()).mul(x.lessThan(1).select(T.float(1), T.float(0)));
    g.positionNode = T.vec3(dir.x.mul(r).mul(R), height.add(0.0004), dir.y.mul(r).mul(R));
    const n = T.varying(T.vec3(dir.x.mul(slope), 1, dir.y.mul(slope)));
    const w = T.positionWorld;
    const calm = T.mx_noise_vec3(T.vec3(w.x.mul(46), this.ctx.time.mul(0.6), w.z.mul(46))).mul(this.wet.mul(0.02).add(0.012));
    g.normalNode = T.transformNormalToView(n.normalize().add(T.vec3(calm.x, 0, calm.z)).normalize());
    this.materials.push(m);
    return m;
  }

  // --- every frame -----------------------------------------------------------------------------------------------------

  protected override reset(): void {
    this.doneFor = -1;
    this.before = 0;
    this.pool.value = 0;
    this.wet.value = 0;
    this.up = 'y';
    (this.share.value as THREE.Vector3).setScalar(1);
    this.last.setScalar(1);
    this.moved = false;
    for (const o of [this.ground, this.wetSpot]) {
      o.matrix.identity();
      o.matrixWorldNeedsUpdate = true;
    }
  }

  protected show(part: PartInstance, _alpha: number, dt: number, _world: SimWorld): void {
    const st = part.state;
    const melt = st['melt'] as number;
    const done = st['done'] === true;
    const { ice, flower } = this;
    if (done) this.doneFor = Math.max(0, this.doneFor) + dt;
    const fall = done ? Math.min(1, Math.max(0, this.doneFor) / COLLAPSE) : 0;
    this.melt.value = melt;
    this.shape(part, melt, fall, dt);
    const heated = melt > this.before;
    this.before = melt;
    this.wet.value += ((melt > 0 ? 1 : 0) - (this.wet.value as number)) * (1 - Math.exp(-dt * 2.2));

    // the last picture of the block stays where the body was removed
    if (ice) {
      if (done) ice.visible = fall < 1;
      if (this.shadow) this.shadow.visible = fall < 1;
      const pose = _m.copy(ice.matrix).multiply(_o.copy(this.offsets.get('eis')!).invert());
      if (!done) this.settle(part, pose);
      if (flower) {
        if (!done) {
          flower.matrix.copy(pose).multiply(this.flowerRest);
        } else {
          // drops out of the collapsing rest, turns over and comes to lie in the water
          const t = Math.min(1, Math.max(0, this.doneFor) / 0.34);
          const k = t * t * (3 - 2 * t);
          _q.slerpQuaternions(this.frozen, LYING, k);
          _p.copy(HEAD).applyMatrix4(this.held);
          const top = _p.y;
          _p.lerp(HEAD_LYING, k).setY(top + (HEAD_LYING.y - top) * t * t);
          _l.compose(_p, _q, _one).multiply(_m.makeTranslation(-HEAD.x, -HEAD.y, -HEAD.z));
          flower.matrix.copy(this.stand).multiply(_l).multiply(this.flowerRest);
        }
        flower.matrixWorldNeedsUpdate = true;
      }
    }

    // one litre would flood the table: the puddle stops where it still looks like one
    const spot = _p.setFromMatrixPosition(this.wetSpot.matrix).applyMatrix4(this.group.matrix);
    const onTable = spot.y < 0.004 && Math.abs(spot.x) < TABLE.hx && Math.abs(spot.z) < TABLE.hz;
    const most = onTable ? PUDDLE : H * 1.15;
    const goal = melt <= 0 ? 0 : most * (0.42 + 0.43 * Math.sqrt(melt) + (done ? 0.15 : 0));
    if (goal > 0 && (this.pool.value as number) === 0) this.pool.value = 0.046;
    this.pool.value += (goal - (this.pool.value as number)) * (1 - Math.exp(-dt * (done ? 5 : 1.8)));
    this.puddle.visible = (this.pool.value as number) > 0.0465 || this.ctx.preview === false && melt > 0;

    if (heated && dt > 0 && !done) {
      this.owed += dt * 15;
      while (this.owed >= 1) {
        this.owed -= 1;
        const a = this.dice.next() * Math.PI * 2;
        const s = this.stood.value as THREE.Vector3;
        const at = this.at(Math.cos(a) * H * s.x * 1.03, this.dice.range(0.006, 0.05), Math.sin(a) * H * s.z * 1.03);
        this.fx.scrap('wasser', at, { velocity: { x: Math.cos(a) * 0.12, y: 0, z: Math.sin(a) * 0.12 }, size: this.dice.range(0.0018, 0.0042), color: 0xffffff, life: 1.2 });
        if (this.dice.next() < 0.4) this.fx.puff(at, { life: 1.6, size: [0.02, 0.075], opacity: 0.09, color: [0.8, 0.82, 0.85], rise: 0.09, drag: 3, turbulence: 0.012 });
      }
    }
  }
  /** Where the block stood in the end, and how the daisy was held in it. */
  private stand = new THREE.Matrix4();
  private held = new THREE.Matrix4();
  private frozen = new THREE.Quaternion();

  /** A point next to the block as it stands on the table. */
  private at(x: number, y: number, z: number): THREE.Vector3 {
    this.group.updateMatrix();
    return new THREE.Vector3(x, y, z).applyMatrix4(this.ground.matrix).applyMatrix4(this.group.matrix);
  }

  /** Measures and middle. A block that has come loose melts at the pace of its collider, which waits while it leans. */
  private shape(part: PartInstance, melt: number, fall: number, dt: number): void {
    const share = this.share.value as THREE.Vector3;
    const body = part.bodies.get('eis');
    const up = part.state['oben'] as string;
    if (up !== this.up) {
      this.up = up;
      const m = _m.makeRotationFromQuaternion(TURNS[up]!);
      (this.turn.value as THREE.Matrix3).setFromMatrix4(m);
      (this.back.value as THREE.Matrix3).setFromMatrix4(m.transpose());
    }
    const axis = up.at(-1) as 'x' | 'y' | 'z';
    if (body?.alive && body.rb.isDynamic()) {
      const half = body.rb.collider(0).halfExtents()!;
      share.lerp(_p.set(half.x, half.y, half.z).divideScalar(H), 1 - Math.exp(-dt * 10));
    } else if (body?.alive) {
      share.setScalar(1 - 0.5 * melt)[axis] = 1 - 0.03 * melt;
    }
    if (body?.alive) this.last.copy(share);
    else share.copy(this.last).multiplyScalar(1 + 0.5 * fall)[axis] = this.last[axis] * Math.max(0.02, 1 - fall * fall);
    // It stays on what it stands on: the lower end of the upright axis is where it was, the sides draw back to the middle.
    const mid = (this.mid.value as THREE.Vector3).set(0, H, 0);
    const sign = up[0] === '-' ? -1 : 1;
    mid[axis] += sign * H * (share[axis] - 1);
    const s = (this.stood.value as THREE.Vector3).copy(share).applyMatrix3(this.turn.value as THREE.Matrix3);
    s.set(Math.abs(s.x), Math.abs(s.y), Math.abs(s.z));
  }
  private last = new THREE.Vector3(1, 1, 1);
  private moved = false;

  /** Finds the place under the block, `pose` being where it is. As long as it has not come loose, that is its own place. */
  private settle(part: PartInstance, pose: THREE.Matrix4): void {
    this.group.updateMatrix();
    if (part.bodies.get('eis')?.rb.isDynamic()) this.moved = true;
    if (this.moved) {
      const middle = _p.set(0, H, 0).applyMatrix4(pose);
      const e = pose.elements;
      const low = middle.y - H * (Math.abs(e[1]!) + Math.abs(e[5]!) + Math.abs(e[9]!));
      // the sides that point across, one of them tells how it is turned on the table
      const side = _p2.set(1, 0, 0).applyMatrix3(this.back.value as THREE.Matrix3).transformDirection(pose);
      _l.makeRotationY(Math.atan2(-side.z, side.x)).setPosition(middle.x, low, middle.z);
      this.ground.matrix.copy(this.group.matrix).invert().multiply(_l);
      this.ground.matrixWorldNeedsUpdate = true;
    }
    this.stand.multiplyMatrices(this.group.matrix, this.ground.matrix);
    this.held.copy(this.stand).invert().multiply(pose);
    this.frozen.setFromRotationMatrix(this.held);
    // The water stays where it is, unless the block goes on melting somewhere else: then a new puddle begins there.
    if (_p.setFromMatrixPosition(this.ground.matrix).distanceTo(_p2.setFromMatrixPosition(this.wetSpot.matrix)) > 0.01) {
      this.wetSpot.matrix.copy(this.ground.matrix);
      this.wetSpot.matrixWorldNeedsUpdate = true;
      this.pool.value = 0;
    }
  }

  override onEvent(e: SimEvent): void {
    if (e.type !== 'melt' || !this.fx || e.data?.['beginnt']) return;
    const at = this.at(0, 0.03, 0);
    this.fx.splash(at, { count: 46, speed: 1.15, spread: 1.25 });
    this.fx.wisp(at, { count: 6, seconds: 0.25, size: 0.13, opacity: 0.14, color: [0.8, 0.82, 0.85] });
  }

  override objects(): THREE.Object3D[] {
    return this.flower ? [...super.objects(), this.flower] : super.objects();
  }

  override dispose(): void {
    this.flower?.removeFromParent();
    this.puddle?.geometry.dispose();
    this.shadow?.geometry.dispose();
    for (const m of this.materials) m.dispose();
    super.dispose();
  }
}

/** Unit disc in the XZ plane, rings closer together at the rim. */
function disc(segments: number, rings: number): THREE.BufferGeometry {
  const pos: number[] = [0, 0, 0];
  const index: number[] = [];
  for (let i = 1; i <= rings; i++) {
    const r = 1 - (1 - i / rings) ** 1.9;
    for (let j = 0; j < segments; j++) pos.push(Math.cos((j / segments) * 2 * Math.PI) * r, 0, -Math.sin((j / segments) * 2 * Math.PI) * r);
  }
  const at = (i: number, j: number): number => (i === 0 ? 0 : 1 + (i - 1) * segments + (j % segments));
  for (let i = 0; i < rings; i++) for (let j = 0; j < segments; j++) {
    if (i > 0) index.push(at(i, j), at(i + 1, j), at(i, j + 1));
    index.push(at(i, j + 1), at(i + 1, j), at(i + 1, j + 1));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setIndex(index);
  return g;
}

/** Middle of the daisy's head in the block and later on the table; its face then looks up at the player. */
const HEAD = new THREE.Vector3(0.004, 0.066, 0.004);
const HEAD_LYING = new THREE.Vector3(0.006, 0.0142, 0.012);
/** For every axis that can point up: the turn that brings it to +Y. */
const TURNS: Record<string, THREE.Quaternion> = Object.fromEntries(Object.entries({
  y: [0, 0, 0], '-y': [180, 0, 0], x: [0, 0, 90], '-x': [0, 0, -90], z: [-90, 0, 0], '-z': [90, 0, 0],
}).map(([k, [x, y, z]]) => [k, new THREE.Quaternion().setFromEuler(new THREE.Euler(...[x!, y!, z!].map(THREE.MathUtils.degToRad) as [number, number, number]))]));
const LYING = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI)
  .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(-0.622, 0, 0.783), THREE.MathUtils.degToRad(94)));

const _m = new THREE.Matrix4();
const _o = new THREE.Matrix4();
const _l = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _p2 = new THREE.Vector3();
const _one = new THREE.Vector3(1, 1, 1);
