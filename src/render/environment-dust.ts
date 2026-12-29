import * as THREE from 'three/webgpu';
import { effectSprite, markEffect } from './engine-materials.ts';
import { T } from './engine-tsl.ts';
import type { N } from './engine-tsl.ts';
import type { EnvConfig, Environment } from './environment.ts';

/**
 * Dust motes that drift through the air and light up inside the shafts of the key light. Positions are a function of
 * time and index, so nothing is simulated or uploaded.
 */
export function makeDust(env: Environment, cfg: NonNullable<EnvConfig['dust']>, amount: number, time: N, pixel: N): THREE.Sprite | null {
  const count = Math.round(cfg.count * amount);
  const key = env.key;
  if (!count || !key) return null;
  const min = T.vec3(...cfg.min);
  const size = T.vec3(...cfg.max).sub(min);
  const id = T.instanceIndex;
  const rnd = (k: number): N => T.hash(id.add(k * 7919));
  const seed = T.vec3(rnd(1), rnd(2), rnd(3));
  const speed = T.vec3(rnd(4).sub(0.5).mul(0.03), rnd(5).sub(0.62).mul(0.018), rnd(6).sub(0.5).mul(0.03));
  const wobble = T.vec3(
    T.sin(time.mul(rnd(7).mul(0.5).add(0.2)).add(rnd(8).mul(6.28))),
    T.sin(time.mul(rnd(9).mul(0.4).add(0.15)).add(rnd(10).mul(6.28))),
    T.cos(time.mul(rnd(11).mul(0.5).add(0.2)).add(rnd(12).mul(6.28))),
  ).mul(0.035);
  const at = seed.add(speed.mul(time).add(wobble).div(size)).fract().mul(size).add(min);
  const center = T.varying(at);
  const dist = at.sub(T.cameraPosition).length();
  // Never thinner than a good pixel (it would flicker); fainter instead.
  const real = rnd(13).pow(3).mul(0.0011).add(0.00035);
  const shown = real.max(dist.mul(pixel).mul(0.8));
  const thin = T.varying(real.div(shown).pow(2));
  const nearFade = T.varying(dist.smoothstep(0.15, 0.5));
  const toLight = key.directionTo(center);
  const c = center.sub(T.cameraPosition).normalize().dot(toLight);
  const phase = T.float(0.51).div(T.float(1.49).sub(c.mul(1.4)).pow(1.5)).mul(0.35).add(0.12);
  const glint = T.sin(time.mul(rnd(14).mul(3).add(0.7)).add(rnd(15).mul(6.28))).mul(0.35).add(0.65);
  const r = T.uv().sub(0.5).length().mul(2);
  const light = new THREE.Color().copy(key.light.color).multiplyScalar(key.light.intensity);
  const tint = new THREE.Color(...cfg.color);
  const falloff = key.spot ? T.float(1).div(key.toLight.sub(center).lengthSq().max(0.05)) : T.float(1);
  const material = effectSprite({
    color: T.vec3(light.r * tint.r, light.g * tint.g, light.b * tint.b).mul(key.hard(center)).mul(phase).mul(falloff).mul(T.varying(glint)),
    opacity: r.smoothstep(1, 0.2).mul(thin).mul(nearFade),
    position: at,
    scale: shown.mul(2.4),
    soft: 0.01,
  });
  material.name = 'Staub';
  const s = new THREE.Sprite(material);
  s.name = 'Staub';
  s.count = count;
  s.frustumCulled = false;
  s.renderOrder = 20;
  return markEffect(s);
}
