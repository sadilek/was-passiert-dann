import * as THREE from 'three/webgpu';
import { DT, GRAVITY } from '../../sim/index.ts';
import type { SimWorld, WaterJet } from '../../sim/index.ts';
import { markEffect } from '../engine-materials.ts';
import { T } from '../engine-tsl.ts';
import type { N } from '../engine-tsl.ts';
import type { Vfx } from './index.ts';
import { Dice } from './pool.ts';
import { dropMaterial } from './scraps.ts';

/** What a watering can throws: the threads of water in the air, and the puddle on the ground. Follows `WaterJet`. */

/** Seconds after the last thread at which one more drop falls from the lowest hole. */
const DRIPS = [0.07, 0.17, 0.33, 0.62, 1.15, 2.1];
const CAPACITY = 260;

/**
 * Threads of water out of the holes of a rose. Every thread is a row of stretched drops: at the rose, where the water is
 * slow, they overlap to a smooth string; further down they are pulled apart into beads, as in a real jet. The whole
 * picture is a function of the time since the can began to pour.
 */
export class Shower {
  readonly mesh: THREE.InstancedMesh;
  private threads: { side: number; up: number; phase: number; size: number }[];
  /** Seconds between two drops of a thread. */
  private beat: number;
  private owed = 0;
  private dice = new Dice(31);

  /** @param radius of the ring of holes, metres */
  constructor(private fx: Vfx, detail: number, radius: number) {
    const n = Math.round(THREE.MathUtils.clamp(12 + 5 * detail, 13, 17));
    this.beat = detail < 0.6 ? 0.0155 : 0.0125;
    const d = new Dice(5);
    this.threads = Array.from({ length: n }, (_, i) => {
      const [r, a] = [radius * Math.sqrt((i + 0.5) / n), i * 2.39996];
      return { side: r * Math.cos(a), up: r * Math.sin(a), phase: d.next(), size: d.range(0.0020, 0.0030) };
    });
    this.mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.5, 8, 6), dropMaterial(), CAPACITY);
    this.mesh.name = 'Wasserstrahl';
    this.mesh.setColorAt(0, new THREE.Color(1, 1, 1));
    (this.mesh.instanceColor!.array as Float32Array).fill(1);
    this.mesh.count = 1;
    this.mesh.setMatrixAt(0, _m.makeScale(0, 0, 0));
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    markEffect(this.mesh);
  }

  /** The mesh has to be a child of something that does not move: all places are in world space. */
  update(jet: WaterJet, alpha: number, dt: number): void {
    const { mesh } = this;
    const end = jet.path[jet.path.length - 1];
    const on = jet.active();
    const poured = jet.since - (on ? (1 - alpha) * DT : 0);
    const now = poured + (on ? 0 : jet.over - (1 - alpha) * DT);
    const late = now - poured;
    let n = 0;
    if (end && jet.since > 0 && late < DRIPS[DRIPS.length - 1]! + 0.5) {
      const o = jet.origin();
      const v = jet.velocity();
      _o.set(o.x, o.y, o.z);
      _v.set(v.x, v.y, v.z);
      _dir.copy(_v).normalize();
      _side.crossVectors(_dir, UP).normalize();
      _up.crossVectors(_side, _dir);
      const flight = (y: number, vy: number): number => (vy + Math.sqrt(Math.max(0, vy * vy + 2 * GRAVITY * (y - end.y)))) / GRAVITY;
      const drop = (age: number, side: number, up: number, size: number, thread: boolean): void => {
        if (n >= CAPACITY || age < 0) return;
        _p.copy(_o).addScaledVector(_side, side).addScaledVector(_up, up);
        _w.copy(_v);
        // The jet spreads on its way: at the ground it is as wide as the middle of the puddle.
        if (thread) _w.addScaledVector(_side, side * 7).addScaledVector(_up, up * 5);
        else _w.multiplyScalar(0.05);
        if (age > flight(_p.y, _w.y)) return;
        _p.addScaledVector(_w, age);
        _p.y -= (GRAVITY / 2) * age * age;
        _w.y -= GRAVITY * age;
        const speed = _w.length();
        const long = thread ? Math.max(size, Math.min(speed * this.beat * 2.1, 0.0150 + 0.004 * Math.sin(side * 900 + up * 700))) : size * (1 + speed * 0.5);
        const thick = thread ? size * (0.62 + 0.36 * Math.min(1, speed)) : size;
        _q.setFromUnitVectors(UP, _w.divideScalar(speed));
        mesh.setMatrixAt(n++, _m.compose(_p, _q, _s.set(thick, long, thick)));
      };
      for (const t of this.threads) {
        // Drops leave at the times (k + phase) · beat, as long as the can pours.
        const first = Math.max(0, Math.ceil((now - 0.5) / this.beat - t.phase));
        for (let k = first; ; k++) {
          const born = (k + t.phase) * this.beat;
          if (born > now || born > poured) break;
          drop(now - born, t.side, t.up, t.size, true);
        }
      }
      const low = -0.0145;
      for (const s of on ? [] : DRIPS) drop(late - s, 0.0015, low, 0.0052, false);
      if (dt > 0) this.crown(end, now - flight(o.y, v.y), poured, dt);
    } else this.owed = 0;
    mesh.visible = n > 0;
    mesh.count = Math.max(1, n);
    if (n) mesh.instanceMatrix.needsUpdate = true;
  }

  /** Droplets that jump up where the water hits. */
  private crown(end: { x: number; y: number; z: number }, landed: number, poured: number, dt: number): void {
    if (landed < 0 || landed > poured) return;
    const d = this.dice;
    this.owed = Math.min(4, this.owed + dt * 62);
    for (; this.owed >= 1; this.owed--) {
      const [a, r] = [d.next() * Math.PI * 2, 0.034 * Math.sqrt(d.next())];
      const out = d.range(0.05, 0.32);
      this.fx.scrap('wasser', { x: end.x + Math.cos(a) * r, y: end.y + 0.002, z: end.z + Math.sin(a) * r }, {
        velocity: { x: Math.cos(a) * out, y: d.range(0.25, 0.75), z: Math.sin(a) * out }, size: d.range(0.0016, 0.0036), color: 0xffffff, life: 2,
      });
    }
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}

// ------------------------------------------------------------------------------------------------------------ puddle

const SECTORS = 48;
/** The mesh reaches this much further than the water: the wood around it gets damp too. */
const DAMP = 0.02;

const nodes = new WeakMap<object, object>();
/** One set of nodes for all puddles; radius and rain come from the `userData` of the mesh. */
function wet(time: N): object {
  let n = nodes.get(time);
  if (n) return n;
  const look = (name: string): N => T.userData(name, 'float');
  const [reach, rain] = [look('_reach'), look('_rain')];
  const p = T.varying(T.positionGeometry.xz);
  const r = p.length();
  const dir = p.div(r.max(1e-4));
  // Water pulls its outline round: a few long waves, no corners.
  const angle = T.atan(p.y, p.x);
  const lobe = (n: number, phase: number, size: number): N => T.sin(angle.mul(n).add(phase)).mul(size);
  const lobes = lobe(2, 0.6, 0.050).add(lobe(3, 2.1, 0.048)).add(lobe(5, 4.4, 0.026)).add(lobe(8, 1.3, 0.012)).add(lobe(13, 5.2, 0.006));
  const inside = reach.mul(lobes.add(0.94)).sub(r);
  const film = inside.smoothstep(0, 0.0011);
  const fray = T.mx_noise_float(p.mul(330)).mul(0.0028);
  const damp = inside.add(fray).smoothstep(-0.0125, 0.0015);
  // Water stands up at its edge and curves down to the wood: that is where the light catches.
  let tilt: N = dir.mul(T.exp(inside.max(0).mul(-520))).mul(0.85);
  // rings from the falling drops
  for (let i = 0; i < 4; i++) {
    const beat = time.mul(3.1).add(i * 0.271);
    const id = beat.floor().mul(12.9898).add(i * 78.233);
    const at = T.vec2(T.sin(id).mul(43758.5453).fract(), T.sin(id.add(4.1)).mul(24634.6345).fract()).sub(0.5).mul(0.062);
    const q = p.sub(at);
    const l = q.length().max(1e-4);
    const age = beat.fract();
    const front = l.sub(age.mul(0.052));
    const wave = T.sin(front.mul(950)).mul(T.exp(front.abs().mul(-170))).mul(age.oneMinus().pow(1.5));
    tilt = tilt.add(q.div(l).mul(wave).mul(rain.mul(0.34)));
  }
  // without rain it is not a perfect mirror either
  tilt = tilt.add(T.vec2(T.mx_noise_float(T.vec3(p.mul(60), 1)), T.mx_noise_float(T.vec3(p.mul(60), 7))).mul(0.018));
  const normal = T.transformNormalToView(T.vec3(tilt.x, 1, tilt.y).normalize());
  n = {
    normalNode: normal,
    roughnessNode: T.float(0.045),
    // The film adds its reflections in full and takes light away from the wood under it (see blending below).
    outputNode: T.vec4(T.output.rgb.mul(film), film.mul(0.40).max(damp.mul(0.34))),
    mrtNode: T.mrt({ velocity: T.vec4(0) }),
  };
  nodes.set(time, n);
  return n;
}

/** Water on the table. Lies on whatever the jet hits, and ends at its edges. */
export class Puddle {
  readonly mesh: THREE.Mesh;
  private pos = new THREE.Float32BufferAttribute(new Float32Array((SECTORS + 1) * 3), 3);
  private at = new THREE.Vector3(NaN);

  constructor(time: N, private most: number) {
    const g = new THREE.BufferGeometry();
    const index: number[] = [];
    const up: number[] = [0, 1, 0];
    for (let i = 0; i < SECTORS; i++) {
      index.push(0, 1 + ((i + 1) % SECTORS), 1 + i);
      up.push(0, 1, 0);
    }
    g.setAttribute('position', this.pos);
    g.setAttribute('normal', new THREE.Float32BufferAttribute(up, 3));
    g.setIndex(index);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), most + DAMP);
    const m = Object.assign(new THREE.MeshStandardNodeMaterial({ color: 0x030405, metalness: 0, transparent: true, depthWrite: false }), wet(time));
    m.name = 'Pfütze';
    m.blending = THREE.CustomBlending;
    m.blendSrc = THREE.OneFactor;
    m.blendDst = THREE.OneMinusSrcAlphaFactor;
    m.polygonOffset = true;
    m.polygonOffsetFactor = -2;
    m.polygonOffsetUnits = -4;
    this.mesh = markEffect(new THREE.Mesh(g, m));
    this.mesh.name = 'Pfütze';
    this.mesh.renderOrder = 1;
    this.mesh.visible = false;
    this.mesh.userData['_reach'] = 0;
    this.mesh.userData['_rain'] = 0;
  }

  /** `rain` 0…1: drops are still falling into it. The mesh has to be a child of something that does not move. */
  update(jet: WaterJet, world: SimWorld, rain: number, dt: number): void {
    const { mesh } = this;
    const { puddle } = jet;
    mesh.visible = !!puddle;
    if (!puddle) return void this.at.set(NaN, 0, 0);
    if (!(this.at.distanceToSquared(puddle.at as THREE.Vector3) < 2.5e-5)) {
      this.at.set(puddle.at.x, puddle.at.y, puddle.at.z);
      this.spread(world);
    }
    const u = mesh.userData;
    u['_reach'] = puddle.r;
    u['_rain'] += (rain - u['_rain']) * (1 - Math.exp(-dt * (rain ? 20 : 3.5)));
  }

  /** Feels its way outwards in every direction until there is no ground any more. */
  private spread(w: SimWorld): void {
    const { at } = this;
    const most = this.most + DAMP;
    const ground = (x: number, z: number): boolean => w.rapier.castRay(
      new w.R.Ray({ x, y: at.y + 0.015, z }, { x: 0, y: -1, z: 0 }), 0.022, true, w.R.QueryFilterFlags.EXCLUDE_SENSORS,
    ) !== null;
    this.mesh.position.set(at.x, at.y + 0.0008, at.z);
    for (let i = 0; i < SECTORS; i++) {
      const [c, s] = [Math.cos((2 * Math.PI * i) / SECTORS), Math.sin((2 * Math.PI * i) / SECTORS)];
      let r = most;
      for (let q = 0.01; q <= most; q += 0.01) if (!ground(at.x + c * q, at.z + s * q)) {
        // down to a millimetre
        for (r = q - 0.01; r < q && ground(at.x + c * r, at.z + s * r);) r += 0.001;
        break;
      }
      this.pos.setXYZ(1 + i, c * r, 0, s * r);
    }
    this.pos.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

const UP = new THREE.Vector3(0, 1, 0);
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _w = new THREE.Vector3();
const _o = new THREE.Vector3();
const _v = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _side = new THREE.Vector3();
const _up = new THREE.Vector3();
