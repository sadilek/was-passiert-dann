import * as THREE from 'three/webgpu';
import { datei } from '../../game/geraet.ts';
import { T } from '../engine-tsl.ts';
import type { N } from '../engine-tsl.ts';
import { Dice } from './pool.ts';

/** Point lights that shine on smoke. */
const POINTS = 3;

interface KeyLight {
  /** Towards the light. */
  direction: N;
  /** Light that a white, matte surface facing it would reflect. */
  color: N;
  /** Fading with the distance to a lamp; for the vertex shader. */
  falloff: N;
  shadow(world: N): N;
}

/** What smoke needs to know about its surroundings: textures, light of the room and of nearby flames. */
export class Air {
  readonly puffA: THREE.Texture;
  readonly puffB: THREE.Texture;
  readonly dice = new Dice(20);
  readonly points = Array.from({ length: POINTS }, () => ({
    position: T.uniform(new THREE.Vector3(0, -50, 0)), color: T.uniform(new THREE.Color(0)), range: T.uniform(1),
  }));
  private env: N;
  private pool: THREE.Object3D | undefined;

  constructor(private scene: THREE.Scene, private clock: () => number) {
    this.env = (scene as N).environmentNode?.env ?? null;
    const load = (name: string): THREE.Texture => {
      const t = new THREE.TextureLoader().load(import.meta.env.BASE_URL + datei(`vfx/${name}.webp`));
      t.name = name;
      t.colorSpace = THREE.NoColorSpace;
      t.premultiplyAlpha = false;
      t.anisotropy = 2;
      return t;
    };
    this.puffA = load('rauch_a');
    this.puffB = load('rauch_b');
  }

  /** Effect clock in seconds. Always the current one: something may be born between two frames. */
  get now(): number {
    return this.clock();
  }

  /** Identity of the room this was built for; the shaders have to be rebuilt when it changes. */
  static roomOf(scene: THREE.Scene): unknown {
    return (scene as N).environmentNode?.env?.key ?? null;
  }

  /** TSL: light from the room that a white surface with this normal reflects. */
  ambient(normal: N, at: N): N {
    const { env } = this;
    if (!env) return T.vec3(0.35);
    return env.pmrem.context({ getUV: () => normal, getTextureLevel: () => T.float(1) }).mul(env.intensity).mul(env.table.at(at));
  }

  key(at: N): KeyLight {
    const key = this.env?.key;
    if (!key) return { direction: T.vec3(0.4, 0.8, 0.45), color: T.vec3(0.8), falloff: T.float(1), shadow: () => T.float(1) };
    const c = new THREE.Color().copy(key.light.color).multiplyScalar(key.light.intensity / Math.PI);
    const falloff = key.spot ? T.float(1).div(key.toLight.sub(at).lengthSq().max(0.05)) : T.float(1);
    return { direction: key.directionTo(at), color: T.vec3(c.r, c.g, c.b).mul(1.25), falloff, shadow: (w) => key.hard(w) };
  }

  /** Copies the strongest effect lights of the pool. */
  update(): void {
    this.pool ??= this.scene.getObjectByName('Effektlichter');
    const on = (this.pool?.children ?? []).filter((l) => l.visible && (l as THREE.PointLight).intensity > 0.005) as THREE.PointLight[];
    on.sort((a, b) => b.intensity - a.intensity);
    this.points.forEach((p, i) => {
      const l = on[i];
      if (!l) {
        (p.color.value as THREE.Color).setRGB(0, 0, 0);
        return;
      }
      (p.position.value as THREE.Vector3).copy(l.position);
      (p.color.value as THREE.Color).copy(l.color).multiplyScalar(l.intensity / Math.PI);
      p.range.value = l.distance || 3;
    });
  }

  dispose(): void {
    this.puffA.dispose();
    this.puffB.dispose();
  }
}
