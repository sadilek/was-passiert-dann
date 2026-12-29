import * as THREE from 'three/webgpu';
import { effectMaterial, makeGlass, markEffect, ORDER } from '../engine-materials.ts';
import { T } from '../engine-tsl.ts';
import type { N } from '../engine-tsl.ts';
import type { Air } from './air.ts';
import type { Vec } from './pool.ts';

/** Half width of the box around the jet, as a share of its length. */
const HALF = 0.3;

/** Roaring flame that shoots down out of a nozzle, ray-marched. One per scene is enough: the rocket's. */
export class Jet {
  readonly object: THREE.Mesh;
  /** World position of the nozzle's mouth. */
  readonly position = T.uniform(new THREE.Vector3());
  /** Metres. */
  readonly length = T.uniform(0.25);
  /** Radius of the nozzle in metres. */
  readonly radius = T.uniform(0.018);
  readonly power = T.uniform(0);
  /** Height of the ground that stops the flame. */
  readonly ground = T.uniform(-10);

  /** `steps`: samples per ray. */
  constructor(time: N, steps = 22) {
    const { position: root, length: L, power } = this;
    const lp = T.positionGeometry;
    const world = root.add(T.vec3(lp.x.mul(2 * HALF), lp.y.mul(1.04).negate().add(0.02), lp.z.mul(2 * HALF)).mul(L));
    const out = T.varying(world);
    const color = T.Fn(() => {
      const o = T.cameraPosition.sub(root).div(L).toVar();
      const d = out.sub(root).div(L).sub(o).normalize().toVar();
      const inv = T.vec3(1).div(d);
      const lo = T.vec3(-HALF, T.float(-1.02).max(this.ground.sub(root.y).div(L)), -HALF).sub(o).mul(inv).toVar();
      const hi = T.vec3(HALF, 0.02, HALF).sub(o).mul(inv).toVar();
      const mn = lo.min(hi);
      const mx = lo.max(hi);
      const t0 = mn.x.max(mn.y).max(mn.z).max(0).toVar();
      const t1 = mx.x.min(mx.y).min(mx.z).toVar();
      const step = t1.sub(t0).max(0).div(steps).toVar();
      const jit = T.interleavedGradientNoise(T.screenCoordinate.xy).toVar();
      const r0 = this.radius.div(L).toVar();
      const sum = T.vec3(0).toVar();
      T.Loop({ start: T.int(0), end: T.int(steps), type: 'int', condition: '<' }, ({ i }: { i: N }) => {
        const p = o.add(d.mul(t0.add(step.mul(T.float(i).add(jit))))).toVar();
        const k = p.y.negate().max(0).toVar();
        const turb = T.mx_noise_float(T.vec3(p.x.mul(16), p.y.mul(7).add(time.mul(19)), p.z.mul(16))).toVar();
        const w = r0.mul(k.mul(5).min(1).mul(0.85).add(0.95)).mul(k.oneMinus().max(0).pow(0.62)).mul(turb.mul(0.75).mul(k.mul(1.6).min(1)).add(1)).max(0.0005).toVar();
        const r = p.xz.length().div(w).toVar();
        const mantle = r.smoothstep(1.25, 0.35).mul(turb.mul(0.5).add(0.8));
        const core = r.smoothstep(0.62, 0.05).mul(k.smoothstep(0.62, 0.0));
        // standing shock diamonds in the core
        const beads = T.sin(k.div(r0).mul(2.1)).mul(0.5).add(0.5).pow(2).mul(k.smoothstep(0.45, 0.02));
        const tint = T.mix(T.vec3(1, 0.46, 0.10), T.vec3(1, 0.17, 0.02), k.smoothstep(0.25, 0.95));
        sum.addAssign(tint.mul(mantle).mul(5.5).add(T.vec3(1, 0.74, 0.42).mul(core.mul(13))).add(T.vec3(0.55, 0.7, 1).mul(core.mul(beads).mul(17))));
      });
      return sum.mul(step).div(r0).mul(0.42).mul(power);
    })();
    const mat = effectMaterial({ color, soft: 0, position: world });
    mat.name = 'Triebwerksstrahl';
    this.object = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), mat);
    this.object.name = 'Triebwerksstrahl';
    this.object.frustumCulled = false;
    this.object.renderOrder = ORDER.fire;
    this.object.visible = false;
    markEffect(this.object);
  }

  dispose(): void {
    this.object.removeFromParent();
    this.object.geometry.dispose();
    (this.object.material as THREE.Material).dispose();
  }
}

/** Pressure waves: thin spherical lenses that race outwards and bend the picture behind them for a tenth of a second. */
export class Shocks {
  readonly objects: THREE.Mesh[] = [];
  private live: { mesh: THREE.Mesh; at: number; r: number; seconds: number }[] = [];

  constructor(private air: Air) {
    const geo = new THREE.SphereGeometry(1, 40, 24);
    for (let i = 0; i < 2; i++) {
      const m = makeGlass({ thickness: 0.02, ior: 1.2, roughness: 0 });
      m.name = 'Druckwelle';
      m.specularIntensity = 0;
      m.envMapIntensity = 0;
      m.depthWrite = false;
      // only the rim bends light; the middle stays clear
      (m as N).thicknessNode = T.normalView.z.abs().oneMinus().pow(3).mul(T.materialThickness);
      const mesh = new THREE.Mesh(geo, m);
      mesh.name = 'Druckwelle';
      mesh.visible = false;
      markEffect(mesh);
      this.objects.push(mesh);
    }
  }

  add(at: Vec, radius: number, seconds: number): void {
    const mesh = this.objects.find((o) => !this.live.some((l) => l.mesh === o)) ?? this.live.shift()!.mesh;
    mesh.position.set(at.x, at.y, at.z);
    this.live.push({ mesh: mesh as THREE.Mesh, at: this.air.now, r: radius, seconds });
  }

  clear(): void {
    this.live = [];
    for (const o of this.objects) o.visible = false;
  }

  update(): void {
    this.live = this.live.filter((l) => {
      const t = (this.air.now - l.at) / l.seconds;
      l.mesh.visible = t >= 0 && t < 1;
      if (t >= 1) return false;
      l.mesh.scale.setScalar(Math.max(0.01, l.r * (1 - (1 - t) ** 2)));
      (l.mesh.material as THREE.MeshPhysicalNodeMaterial).thickness = 0.11 * (1 - t) ** 1.5;
      return true;
    });
  }

  dispose(): void {
    for (const o of this.objects) {
      o.removeFromParent();
      (o.material as THREE.Material).dispose();
    }
    this.objects[0]!.geometry.dispose();
  }
}

const MARKS = 10;

/** Burn marks on the table: soot that stays until the machine is reset. */
export class Scorch {
  readonly object: THREE.Mesh;
  private data = new Float32Array(MARKS * 8);
  readonly buffer = new THREE.InstancedInterleavedBuffer(this.data, 8, 1);
  private n = 0;

  constructor() {
    const a = T.instancedBufferAttribute(this.buffer, 'vec4', 8, 0); // place, radius
    const b = T.instancedBufferAttribute(this.buffer, 'vec4', 8, 4); // strength, seed
    const lp = T.positionGeometry;
    const uv = T.varying(lp.xz);
    const seed = T.varying(b.y);
    const ang = T.atan(uv.y, uv.x);
    const rays = T.mx_noise_float(T.vec3(T.cos(ang).mul(2.2), T.sin(ang).mul(2.2), seed.mul(50))).mul(0.26);
    const grain = T.mx_fractal_noise_float(T.vec3(uv.mul(6), seed.mul(20)), 3).mul(0.35);
    const r = uv.length().mul(1.15).add(rays.mul(uv.length().smoothstep(0.15, 0.7))).add(grain.mul(0.5));
    const mat = effectMaterial({
      color: T.vec3(0.006, 0.005, 0.0045), opacity: r.smoothstep(0.95, 0.05).pow(1.7).mul(T.varying(b.x)), additive: false, soft: 0,
      position: a.xyz.add(lp.mul(a.w)),
    });
    mat.name = 'Brandfleck';
    mat.polygonOffset = true;
    mat.polygonOffsetFactor = -2;
    mat.polygonOffsetUnits = -4;
    this.object = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), mat);
    this.object.name = 'Brandflecken';
    this.object.frustumCulled = false;
    this.object.renderOrder = 1;
    (this.object as N).count = 1;
    this.object.visible = false;
    markEffect(this.object);
  }

  add(at: Vec, radius: number, strength: number, seed: number): void {
    const i = this.n++ % MARKS;
    this.data.set([at.x, at.y + 0.0009 + i * 0.00004, at.z, radius, strength, seed, 0, 0], i * 8);
    this.buffer.needsUpdate = true;
    this.object.visible = true;
    (this.object as N).count = Math.min(MARKS, this.n);
  }

  clear(): void {
    this.n = 0;
    this.object.visible = false;
  }

  dispose(): void {
    this.object.removeFromParent();
    this.object.geometry.dispose();
    (this.object.material as THREE.Material).dispose();
  }
}
