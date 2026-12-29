import * as THREE from 'three/webgpu';
import { TABLE } from '../sim/index.ts';
import { drawNow } from './engine-shaders.ts';
import { T } from './engine-tsl.ts';
import type { N } from './engine-tsl.ts';

const W = 104;
const H = 56;

/**
 * How bright is the ambient light at each spot of the table, compared with what the panorama says? Taken from the
 * lightmap of the table top, so parts get darker towards the dim end of the table and match the surface they stand on,
 * whatever the panorama was rendered with.
 */
export class TableLight {
  private data = new Uint16Array(W * H * 4).fill(THREE.DataUtils.toHalfFloat(1));
  private tex = new THREE.DataTexture(this.data, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
  /** Direction from which most of the soft light comes, and how much more than from everywhere else (0…1). */
  readonly main = { direction: new THREE.Vector3(0, 1, 0), focus: 0 };

  constructor() {
    this.tex.name = 'Tischlicht';
    this.tex.minFilter = this.tex.magFilter = THREE.LinearFilter;
    this.tex.needsUpdate = true;
  }

  /** TSL rgb factor for ambient light at a world position. */
  at(world: N): N {
    return T.texture(this.tex, world.xz.div(T.vec2(TABLE.hx * 2, TABLE.hz * 2)).add(0.5)).level(0).rgb;
  }

  /** @param lit meshes that carry a lightmap */
  async measure(renderer: THREE.WebGPURenderer, room: THREE.Object3D, pano: THREE.Texture): Promise<void> {
    const sky = panoramaLight(pano);
    this.main.direction.copy(sky.direction);
    this.main.focus = sky.focus;
    const light = await this.capture(renderer, room);
    if (!light) {
      this.data.fill(THREE.DataUtils.toHalfFloat(1));
    } else {
      for (let i = 0; i < W * H; i++) for (let c = 0; c < 3; c++) {
        const k = light[i * 3 + c]! / Math.max(1e-5, sky.up[c as 0 | 1 | 2]);
        this.data[i * 4 + c] = THREE.DataUtils.toHalfFloat(THREE.MathUtils.clamp(k, 0.15, 14));
      }
    }
    this.tex.needsUpdate = true;
  }

  /** Looks straight down on the table top with a camera that sees nothing but a thin slab around y = 0. */
  private async capture(renderer: THREE.WebGPURenderer, room: THREE.Object3D): Promise<Float32Array | null> {
    const scene = new THREE.Scene();
    const cache = new Map<THREE.Texture, THREE.MeshBasicNodeMaterial>();
    room.updateMatrixWorld(true);
    room.traverse((o) => {
      const m = o as THREE.Mesh;
      const lm = m.isMesh ? (m.material as THREE.MeshStandardMaterial).lightMap : null;
      if (!lm) return;
      let mat = cache.get(lm);
      if (!mat) {
        mat = new THREE.MeshBasicNodeMaterial();
        (mat as N).colorNode = T.vec4(T.texture(lm, T.uv(1)).rgb, 1);
        mat.side = THREE.DoubleSide;
        cache.set(lm, mat);
      }
      const copy = new THREE.Mesh(m.geometry, mat);
      copy.matrixAutoUpdate = false;
      copy.matrix.copy(m.matrixWorld);
      scene.add(copy);
    });
    const cam = new THREE.OrthographicCamera(-TABLE.hx, TABLE.hx, TABLE.hz, -TABLE.hz, 0.001, 0.04);
    cam.position.set(0, 0.015, 0);
    cam.up.set(0, 0, -1);
    cam.lookAt(0, -1, 0);
    const target = new THREE.RenderTarget(W, H, { type: THREE.HalfFloatType });
    const color = renderer.getClearColor(new THREE.Color() as never).clone();
    const alpha = renderer.getClearAlpha();
    const state = THREE.RendererUtils.resetRendererState(renderer as never, {} as never);
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(target);
    drawNow(renderer, () => renderer.render(scene, cam));
    THREE.RendererUtils.restoreRendererState(renderer as never, state);
    renderer.setClearColor(color, alpha);
    const raw = (await renderer.readRenderTargetPixelsAsync(target, 0, 0, W, H)) as Uint16Array;
    target.dispose();
    for (const m of cache.values()) m.dispose();
    return smooth(raw, renderer.coordinateSystem === THREE.WebGPUCoordinateSystem);
  }

  dispose(): void {
    this.tex.dispose();
  }
}

/** Fills holes and blurs over about 12 cm: parts feel the light around them, not the texel under their feet. */
function smooth(raw: Uint16Array, topDown: boolean): Float32Array | null {
  let cur = new Float32Array(W * H * 4);
  let covered = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const s = ((topDown ? y : H - 1 - y) * W + x) * 4;
    const d = (y * W + x) * 4;
    const a = THREE.DataUtils.fromHalfFloat(raw[s + 3]!) > 0.5 ? 1 : 0;
    covered += a;
    for (let c = 0; c < 3; c++) cur[d + c] = THREE.DataUtils.fromHalfFloat(raw[s + c]!) * a;
    cur[d + 3] = a;
  }
  if (covered < W * H * 0.3) return null;
  const R = 6;
  const kernel = Array.from({ length: 2 * R + 1 }, (_, i) => Math.exp(-((i - R) ** 2) / (2 * 2.6 ** 2)));
  for (const [dx, dy] of [[1, 0], [0, 1]] as const) {
    const next = new Float32Array(cur.length);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let k = -R; k <= R; k++) {
      const sx = THREE.MathUtils.clamp(x + dx * k, 0, W - 1);
      const sy = THREE.MathUtils.clamp(y + dy * k, 0, H - 1);
      for (let c = 0; c < 4; c++) next[(y * W + x) * 4 + c]! += cur[(sy * W + sx) * 4 + c]! * kernel[k + R]!;
    }
    cur = next;
  }
  const out = new Float32Array(W * H * 3);
  for (let i = 0; i < W * H; i++) for (let c = 0; c < 3; c++) out[i * 3 + c] = cur[i * 4 + c]! / Math.max(1e-4, cur[i * 4 + 3]!);
  return out;
}

/** Irradiance / π of the panorama on a horizontal surface, and the main direction of its light above the horizon. */
function panoramaLight(t: THREE.Texture): { up: [number, number, number]; direction: THREE.Vector3; focus: number } {
  const { data, width, height } = t.image as { data: Uint16Array | Uint32Array | Float32Array; width: number; height: number };
  /** Channel c of pixel i. */
  const get = (i: number, c: number): number => {
    if (data instanceof Uint32Array) { // RGB9E5: three mantissas and one exponent
      const v = data[i]!;
      return ((v >>> (9 * c)) & 511) * 2 ** ((v >>> 27) - 24);
    }
    const v = data[i * 4 + c]!;
    return data instanceof Uint16Array ? THREE.DataUtils.fromHalfFloat(v) : v;
  };
  const up: [number, number, number] = [0, 0, 0];
  const dir = new THREE.Vector3();
  let total = 0;
  const step = Math.max(1, Math.round(width / 256));
  for (let y = 0; y < height; y += step) {
    const theta = ((y + step / 2) / height) * Math.PI;
    const dw = Math.sin(theta) * ((Math.PI / height) * step) * (((2 * Math.PI) / width) * step);
    const cos = Math.cos(theta);
    if (cos <= 0) continue;
    for (let x = 0; x < width; x += step) {
      const i = (t.flipY ? y : height - 1 - y) * width + x;
      const phi = ((x + step / 2) / width) * 2 * Math.PI;
      let lum = 0;
      for (let c = 0; c < 3; c++) {
        const v = get(i, c);
        up[c as 0 | 1 | 2] += (v * cos * dw) / Math.PI;
        lum += v * dw * (c === 0 ? 0.2126 : c === 1 ? 0.7152 : 0.0722);
      }
      // three: u = atan2(z, x) / 2π + 0.5
      dir.x -= lum * Math.sin(theta) * Math.cos(phi);
      dir.z -= lum * Math.sin(theta) * Math.sin(phi);
      dir.y += lum * cos;
      total += lum;
    }
  }
  const focus = total > 0 ? dir.length() / total : 0;
  return { up, direction: dir.lengthSq() > 0 ? dir.normalize() : new THREE.Vector3(0, 1, 0), focus };
}
