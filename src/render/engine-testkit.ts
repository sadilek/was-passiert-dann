import * as THREE from 'three/webgpu';
import type { Engine } from './engine.ts';
import { effectMaterial, effectSprite, makeGlass, makeGlow, markEffect, ORDER, settleGlass } from './engine-materials.ts';
import { T } from './engine-tsl.ts';
import type { N } from './engine-tsl.ts';

/**
 * Material samples for judging the renderer and as living examples for part views. Development only: load it in the page
 * with `(await import('/src/render/engine-testkit.ts')).materialTable(g.engine)`.
 */
export function materialTable(engine: Engine): { root: THREE.Group; update(t: number): void } {
  const root = new THREE.Group();
  root.name = 'Materialtisch';
  const time = (engine as N).clock;
  const add = <M extends THREE.Mesh>(m: M, x: number, y: number, z: number): M => {
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    root.add(m);
    return m;
  };
  const ball = (mat: THREE.Material, x: number, z: number, r = 0.05): THREE.Mesh => add(new THREE.Mesh(new THREE.SphereGeometry(r, 64, 48), mat), x, r, z);
  const std = (color: number, roughness: number, metalness = 0, more: object = {}): THREE.MeshPhysicalNodeMaterial =>
    Object.assign(new THREE.MeshPhysicalNodeMaterial({ color, roughness, metalness }), more);

  ball(std(0xffffff, 0.04, 1), -0.6, 0);
  ball(std(0xffc868, 0.22, 1), -0.46, 0);
  ball(std(0xb01818, 0.45, 0, { clearcoat: 1, clearcoatRoughness: 0.04 }), -0.32, 0);
  ball(std(0xb87333, 0.35, 1, { anisotropy: 0.8 }), -0.18, 0);
  ball(std(0x2b3a78, 0.9, 0, { sheen: 1, sheenRoughness: 0.35, sheenColor: new THREE.Color(0.5, 0.6, 1) }), -0.04, 0);
  ball(std(0x1a1a1a, 0.55), 0.1, 0);
  ball(makeGlass({ thickness: 0.05, color: 0x3f9f7a, tint: 0.12 }), 0.22, 0.02, 0.03);
  ball(makeGlass({ thickness: 0.05 }), 0.3, 0.02, 0.03);
  add(new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.08, 4, 4, 4), makeGlass({ thickness: 0.07, roughness: 0.18, ior: 1.31, color: 0xcfeaf5, tint: 0.3 })), 0.42, 0.04, 0);
  for (let i = 0; i < 3; i++) add(new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.1, 0.05), std([0xe8e4da, 0x2f6f5e, 0xc8443a][i]!, 0.35)), -0.55 + i * 0.05, 0.05, 0.22);

  // Bulb: hollow glass, filament, real light
  const bulb = add(new THREE.Mesh(new THREE.SphereGeometry(0.04, 48, 32), makeGlass({ hollow: true, thickness: 0.002 })), 0.6, 0.11, 0);
  bulb.castShadow = false;
  add(new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.07, 32), std(0xb58a3c, 0.3, 1)), 0.6, 0.035, 0);
  const wire = add(new THREE.Mesh(new THREE.TorusGeometry(0.014, 0.0011, 8, 32, Math.PI), std(0x222222, 0.6)), 0.6, 0.1, 0);
  const glow = makeGlow(wire, 0xffa24a);
  glow.strength = 60;
  const lamp = engine.lights.acquire({ color: 0xffd7a2, intensity: 0.9, range: 1.6 });
  lamp.position.set(0.6, 0.115, 0);

  // Candle: body, flame as a sprite with procedural shape, flickering light
  add(new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.021, 0.09, 40), std(0xf2e6cc, 0.5, 0, { sheen: 0.3 })), 0.3, 0.045, 0.25);
  const uv = T.uv();
  const sway = T.mx_noise_float(T.vec3(uv.y.mul(1.4), time.mul(2.2), 3)).mul(uv.y.mul(uv.y)).mul(0.22);
  const p = T.vec2(uv.x.sub(0.5).add(sway), uv.y);
  const width = T.smoothstep(0, 0.22, p.y).mul(T.smoothstep(1, 0.25, p.y)).mul(0.24).add(0.004);
  const body = T.smoothstep(1, 0.55, p.x.abs().div(width));
  const heat = T.mix(T.vec3(0.05, 0.12, 0.9), T.vec3(1, 0.42, 0.08), p.y.smoothstep(0.08, 0.3));
  const flame = new THREE.Sprite(effectSprite({ color: T.mix(heat, T.vec3(1, 0.72, 0.32), body.mul(p.y.smoothstep(0.1, 0.4))).mul(14), opacity: body, scale: T.vec2(0.045, 0.06), soft: 0.004 }));
  flame.position.set(0.3, 0.121, 0.25);
  flame.renderOrder = ORDER.fire;
  root.add(markEffect(flame));
  const candle = engine.lights.acquire({ color: 0xffc169, intensity: 0.16, range: 1.2, flicker: 1 });
  candle.position.set(0.3, 0.125, 0.25);

  // Sparks: one instanced sprite, positions computed from the index
  const id = T.instanceIndex;
  const born = T.hash(id);
  const life = time.mul(1.1).add(born).fract();
  const a = T.hash(id.add(77)).mul(6.283);
  const v = T.hash(id.add(133)).mul(0.25).add(0.12);
  const at = T.vec3(T.cos(a).mul(v), T.hash(id.add(9)).mul(0.5).add(0.5), T.sin(a).mul(v)).mul(life).sub(T.vec3(0, life.mul(life).mul(0.7), 0));
  const sparks = new THREE.Sprite(effectSprite({ color: T.vec3(1, 0.5, 0.15).mul(T.varying(life.oneMinus().pow(2).mul(40))), opacity: T.uv().sub(0.5).length().smoothstep(0.5, 0.1), position: at, scale: T.float(0.004), soft: 0 }));
  sparks.count = 60;
  sparks.frustumCulled = false;
  sparks.position.set(0.05, 0.02, 0.25);
  sparks.renderOrder = ORDER.sparks;
  root.add(markEffect(sparks));

  // Smoke: normal blending, lit by a constant
  const puff = T.varying(time.mul(0.35).add(id.toFloat().div(14)).fract());
  const rise = time.mul(0.35).add(id.toFloat().div(14)).fract();
  const smoke = new THREE.Sprite(effectSprite({
    color: T.vec3(0.06, 0.058, 0.055), additive: false, soft: 0.05,
    opacity: T.uv().sub(0.5).length().smoothstep(0.5, 0).mul(T.mx_fractal_noise_float(T.vec3(T.uv().mul(4), puff.mul(3)), 3).mul(0.7).add(0.6).clamp(0, 1)).mul(puff.oneMinus()).mul(puff.smoothstep(0, 0.1)).mul(0.5),
    position: T.vec3(T.sin(rise.mul(4).add(id.toFloat())).mul(0.02), rise.mul(0.35), 0), scale: rise.mul(0.12).add(0.03),
  }));
  smoke.count = 14;
  smoke.frustumCulled = false;
  smoke.position.set(-0.2, 0.02, 0.25);
  smoke.renderOrder = ORDER.smoke;
  root.add(markEffect(smoke));

  // Laser beam
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.002, 0.002, 1, 12, 1, true).rotateZ(Math.PI / 2), effectMaterial({ color: T.vec3(1, 0.05, 0.03).mul(12), opacity: T.normalView.z.abs().pow(2), soft: 0 }));
  beam.position.set(0, 0.03, 0.4);
  root.add(markEffect(beam));

  settleGlass(root);
  engine.scene.add(root);
  const mover = root.children[0]!;
  return {
    root,
    update(t: number): void {
      mover.position.z = Math.sin(t * 3) * 0.2;
    },
  };
}

/** The same objects as in `pipeline/test_env.py ref`, for comparing the picture with a path-traced one. */
export function referenceSet(engine: Engine): THREE.Group {
  const root = new THREE.Group();
  const put = (g: THREE.BufferGeometry, pos: [number, number, number], color: [number, number, number], roughness: number, metalness = 0): void => {
    const m = new THREE.Mesh(g, new THREE.MeshStandardNodeMaterial({ color: new THREE.Color(...color), roughness, metalness }));
    m.position.set(...pos);
    m.castShadow = m.receiveShadow = true;
    root.add(m);
  };
  const box = (x: number, y: number, z: number): THREE.BufferGeometry => new THREE.BoxGeometry(x, y, z);
  const ball = (r: number): THREE.BufferGeometry => new THREE.SphereGeometry(r, 96, 64);
  put(box(0.1, 0.2, 0.05), [-0.1, 0.1, 0.15], [0.7, 0.45, 0.22], 0.5);
  put(box(0.015, 0.1, 0.05), [0.15, 0.05, 0.2], [0.8, 0.76, 0.68], 0.4);
  put(box(0.015, 0.1, 0.05), [0.2, 0.05, 0.2], [0.03, 0.18, 0.12], 0.4);
  put(box(0.12, 0.12, 0.12), [0.55, 0.06, -0.15], [0.6, 0.06, 0.05], 0.35);
  put(ball(0.06), [-0.45, 0.06, 0.2], [0.5, 0.5, 0.5], 0.6);
  put(ball(0.05), [0.38, 0.05, 0.25], [0.95, 0.95, 0.95], 0.08, 1);
  put(ball(0.05), [-0.62, 0.05, -0.1], [0.88, 0.62, 0.28], 0.25, 1);
  engine.scene.add(root);
  return root;
}
