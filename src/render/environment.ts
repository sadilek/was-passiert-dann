import * as THREE from 'three/webgpu';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { vorhanden } from '../app/vorhanden.ts';
import { datei } from '../game/geraet.ts';
import type { WorldId } from '../sim/index.ts';
import { T } from './engine-tsl.ts';
import type { N } from './engine-tsl.ts';
import { freeAfterUpload } from './engine-device.ts';
import { LightList } from './engine-lighting.ts';
import type { LightPool } from './engine-lights.ts';
import { commonLayout, fillMaps } from './engine-common.ts';
import { applyGlassMode, glassMode } from './engine-materials.ts';
import { blurred } from './engine-shaders.ts';
import { loadHdr } from './environment-decode.ts';
import { WallPictures } from './environment-pictures.ts';
import { TableLight } from './environment-probe.ts';
import { KeyShadow, ROOM_LAYER } from './environment-shadow.ts';
import type { KeyLightConfig } from './environment-shadow.ts';

export { ROOM_LAYER };

type Vec3 = [number, number, number];

/** env.json, see docs/ENV.md. */
export interface EnvConfig {
  /** File type of the lightmaps: lm_<name>.<format>. */
  format: 'exr' | 'ktx2' | 'hdr';
  exposure: number;
  keyLight: KeyLightConfig;
  lights: { name: string; position: Vec3; color: Vec3; intensity: number; flicker?: number; range?: number }[];
  panorama: string;
  panoramaPosition: Vec3;
  parallaxBox: { min: Vec3; max: Vec3 };
  godrays?: { density: number; color: Vec3 };
  dust?: { count: number; min: Vec3; max: Vec3; color: Vec3 };
  grade?: { temperature?: number; tint?: number; contrast?: number; saturation?: number; lift?: Vec3; vignette?: number };
  cameraBounds: { min: Vec3; max: Vec3 };
  defaultCamera?: { target: Vec3; azimuth: number; polar: number; distance: number };
}

const FALLBACK = '_test';
const LUMA = T.vec3(0.2126, 0.7152, 0.0722);
/**
 * One lookup for both who need it: the diffuse light, and the reflections that fade where it is dark. The context of a
 * reflection says where textures are to be read; the lightmap is none of those.
 */
const LIGHTMAP = T.materialReference('lightMap', 'texture').context({ getUV: () => T.uv(1), getTextureLevel: null }).rgb.toVar();
const BAKED = LIGHTMAP.mul(T.materialReference('lightMapIntensity', 'float'));

/**
 * Reflections from the room panorama, corrected for the position inside the room. Lightmapped surfaces take their
 * diffuse light from the lightmap only, and their reflections fade where the lightmap says that it is dark.
 *
 * One node serves all materials of a kind, and whatever differs between them is looked up in the material. That is the
 * condition for three to write the shader once instead of eighty times per room.
 */
class RoomEnvNode extends THREE.Node {
  static get type(): string {
    return 'RoomEnvNode';
  }
  private around: N;
  constructor(private env: Environment, private lit: boolean) {
    super('vec3');
    this.around = env.table.at(T.positionWorld).toVar();
  }
  override setup(builder: N): N {
    const { getUV, getTextureLevel } = builder.context;
    const { pmrem, boxMin, boxMax, probe, intensity } = this.env;
    const level = getTextureLevel ? getTextureLevel(this) : T.float(0);
    const irradiance = level.isConstNode === true && level.value === 1;
    if (irradiance && this.lit) return T.vec3(0);
    const dir = (getUV ? getUV(this, builder) : T.normalWorld).toVar();
    if (irradiance) return pmrem.context({ getUV: () => dir, getTextureLevel: () => level }).mul(intensity).mul(this.around);

    const p = T.positionWorld;
    const inv = T.vec3(1).div(dir.abs().max(1e-5).mul(dir.lessThan(0).select(T.vec3(-1), T.vec3(1))));
    const far = boxMax.sub(p).mul(inv).max(boxMin.sub(p).mul(inv)).toVar();
    const dist = far.x.min(far.y).min(far.z).toVar();
    const corrected = p.add(dir.mul(dist)).sub(probe).normalize();
    // Objects outside the box (seen through a window) keep the plain direction.
    const uvw = dist.greaterThan(0).select(corrected, dir);
    let radiance = pmrem.context({ getUV: () => uvw, getTextureLevel: () => level }).mul(intensity);
    if (this.lit) {
      const here = LIGHTMAP.dot(LUMA);
      const probeLight = pmrem.context({ getUV: () => T.normalWorldGeometry, getTextureLevel: () => T.float(1) }).dot(LUMA).max(1e-4);
      const occ = here.div(probeLight).clamp(0, 1.25);
      radiance = radiance.mul(T.mix(T.float(1), occ, level.smoothstep(0.02, 0.45).mul(0.85)));
    } else radiance = radiance.mul(T.mix(T.vec3(1), this.around, level.smoothstep(0, 0.5)));
    return radiance;
  }
}

/** Everything that belongs to a world: room, lightmaps, reflections, key light, mood. One instance, reloaded per world. */
export class Environment {
  config: EnvConfig | null = null;
  /** Name of the folder in public/envs/ that is actually shown. */
  source = '';
  key: KeyShadow | null = null;
  readonly room = new THREE.Group();
  readonly pmrem: N;
  readonly boxMin = T.uniform(new THREE.Vector3(-2.6, -0.9, -1.8));
  readonly boxMax = T.uniform(new THREE.Vector3(2.6, 1.9, 2.6));
  readonly probe = T.uniform(new THREE.Vector3(0, 0.35, 0));
  readonly intensity = T.uniform(1);
  /** Ambient light on the table, for everything that has no lightmap. */
  readonly table = new TableLight();
  readonly pictures = new WallPictures();
  /** Lights for the room: key light and effect lights, without the baked ones. */
  readonly roomLights = new LightList({ maxPointLights: 8 });
  private fills: { light: THREE.PointLight; base: number; flicker: number }[] = [];
  private pano: THREE.Texture | null = null;
  /**
   * The view out of the window. A mesh, because three's own background first turns the panorama into a cube of 70 MB (in
   * the same format, impossible with RGB9E5), and its mesh is never freed. Writes no depth: for occlusion, reflections
   * and focus there is nothing.
   */
  private readonly outside: N;
  private readonly sky: THREE.Mesh;
  private black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  private disposables: { dispose(): void }[] = [];
  private gltf: GLTFLoader;
  private ktx2: KTX2Loader;
  private reflections: THREE.CubeRenderTarget | null = null;
  private token = 0;
  /** By what the code of the shader depends on but three does not look at when it compares two materials. */
  private kinds = new Map<string, RoomEnvNode>();

  constructor(private scene: THREE.Scene, private renderer: THREE.WebGPURenderer, private pool: LightPool) {
    this.room.name = 'Raum';
    scene.add(this.room);
    this.black.mapping = THREE.EquirectangularReflectionMapping;
    this.black.minFilter = this.black.magFilter = THREE.LinearFilter;
    this.black.needsUpdate = true;
    this.outside = T.texture(this.black, T.equirectUV(T.positionLocal.normalize())).level(0);
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false });
    m.name = 'Himmel';
    (m as N).colorNode = T.vec4(this.outside.rgb, 1);
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(32, 48, 24), m);
    this.sky.name = 'Himmel';
    this.sky.layers.set(ROOM_LAYER);
    this.sky.renderOrder = 1000; // behind everything, so only what is left of the picture is shaded
    this.sky.frustumCulled = false;
    this.sky.visible = false;
    scene.add(this.sky);
    this.pmrem = T.pmremTexture(this.black);
    (scene as unknown as { environmentNode: N }).environmentNode = new RoomEnvNode(this, false);
    this.ktx2 = new KTX2Loader().setTranscoderPath(`${import.meta.env.BASE_URL}basis/`);
    this.gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).setKTX2Loader(this.ktx2);
  }

  /** Shares the decoders with the part models. */
  get loader(): GLTFLoader {
    return this.gltf;
  }

  prepare(): void {
    this.ktx2.detectSupport(this.renderer as never);
    // Compiles the shaders for the reflections while the first room is still on its way.
    void blurred(this.renderer, (gen, to) => gen.fromEquirectangular(this.black, to)).then((t) => t.dispose(), () => {});
  }

  /**
   * Two rooms at once are too much for a tablet, so the old one goes before the new one is loaded. `beforeUnload` has to
   * stop drawing; the last picture stays on the screen, and the interface closes its curtain anyway.
   * @returns false if a newer call overtook this one.
   */
  async load(world: WorldId, shadowSize: { parts: number; room: number }, anisotropy: number, beforeUnload: () => void = () => {}): Promise<boolean> {
    const token = ++this.token;
    let name: string = world;
    let config = vorhanden(`envs/${name}/room.glb`) ? await fetchJson<EnvConfig>(this.url(name, 'env.json')) : null;
    if (!config) {
      console.info(`[render] Raum „${world}“ fehlt noch, nehme den Testraum`);
      name = FALLBACK;
      config = await fetchJson<EnvConfig>(this.url(name, 'env.json'));
    }
    if (!config) throw new Error('Weder Raum noch Testraum vorhanden (public/envs/_test, siehe pipeline/test_env.py)');
    if (token !== this.token) return false;
    if (name === this.source) return true;
    const cfg = config;
    beforeUnload();
    this.unload();
    // Which lightmaps there are stands in the model only; the list of files knows it already, so nothing waits for that.
    const early = new Map<string, Promise<THREE.Texture>>();
    const lightmap = (n: string): Promise<THREE.Texture> => {
      let t = early.get(n);
      if (!t) early.set(n, t = this.texture(this.url(name, `lm_${n}.${cfg.format}`)));
      return t;
    };
    const own = (f: string) => datei(f) !== f, small = own(`envs/${name}/env.json`);
    for (const n of ['arch', 'props', 'tisch', 'rand']) {
      const f = `envs/${name}/lm_${n}.${cfg.format}`;
      if (small ? own(f) : vorhanden(f)) lightmap(n).catch(() => {});
    }
    const [gltf, pano] = await Promise.all([
      this.gltf.loadAsync(this.url(name, 'room.glb')), this.texture(this.url(name, cfg.panorama)),
    ]);
    const maps = new Map<string, THREE.Texture>();
    const names = new Set<string>();
    gltf.scene.traverse((o) => {
      const lm = (o as THREE.Mesh).isMesh ? lightmapOf(o) : null;
      if (lm) names.add(lm);
    });
    await Promise.all([...names].map(async (n) => {
      const t = await lightmap(n);
      // The loaders for EXR/HDR deliver images upside down compared with glTF texture coordinates.
      if (cfg.format !== 'ktx2') t.flipY = cfg.format === 'exr';
      t.colorSpace = THREE.NoColorSpace;
      t.minFilter = (t.mipmaps?.length ?? 0) > 1 ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.channel = 1;
      t.needsUpdate = true;
      maps.set(n, t);
    }));
    for (const [n, t] of early) if (!names.has(n)) t.then((x) => x.dispose(), () => {});
    if (token !== this.token) {
      disposeTree(gltf.scene);
      for (const t of [pano, ...maps.values()]) t.dispose();
      return false;
    }

    this.config = cfg;
    this.source = name;
    this.disposables.push(...maps.values());
    freeAfterUpload([pano, ...maps.values()]);

    // Key light and its shadow
    const box = new THREE.Box3(new THREE.Vector3(...cfg.parallaxBox.min), new THREE.Vector3(...cfg.parallaxBox.max));
    const key = new KeyShadow(cfg.keyLight, box.clone().expandByScalar(0.25), (this.renderer.backend as N).isWebGLBackend === true);
    key.setSize(shadowSize.parts, shadowSize.room);
    this.key = key;
    this.scene.add(key.light, key.light.target);
    for (const l of cfg.lights ?? []) {
      const light = new THREE.PointLight(new THREE.Color(...l.color), l.intensity, l.range ?? 0, 2);
      light.name = l.name;
      light.position.set(...l.position);
      light.layers.enableAll();
      this.scene.add(light);
      this.fills.push({ light, base: l.intensity, flicker: l.flicker ?? 0 });
    }

    // Reflections
    pano.mapping = THREE.EquirectangularReflectionMapping;
    this.pano = pano;
    this.outside.value = pano;
    this.sky.visible = true;
    (this.boxMin.value as THREE.Vector3).set(...cfg.parallaxBox.min);
    (this.boxMax.value as THREE.Vector3).set(...cfg.parallaxBox.max);
    (this.probe.value as THREE.Vector3).set(...cfg.panoramaPosition);

    this.addRoom(gltf.scene, maps, anisotropy);
    this.syncLights();
    await Promise.all([this.reflect(pano), this.table.measure(this.renderer, this.room, pano), this.pictures.fetch(true)]);
    key.setSky(this.table.main.direction, this.table.main.focus);
    return true;
  }

  /** Blurred copies of the panorama for every roughness, computed once per room. */
  private async reflect(pano: THREE.Texture): Promise<void> {
    const target = await blurred(this.renderer, (gen, to) => gen.fromEquirectangular(pano, to));
    if (this.pano !== pano) return target.dispose();
    this.reflections = target;
    this.pmrem.value = target.texture;
  }

  private addRoom(root: THREE.Object3D, maps: Map<string, THREE.Texture>, anisotropy: number): void {
    const cache = new Map<string, THREE.Material>();
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const lm = lightmapOf(mesh);
      const src = mesh.material as THREE.MeshStandardMaterial;
      const picture = extrasOf(mesh)['bild'] as string | undefined;
      const id = `${src.uuid}|${lm ?? ''}|${picture ?? ''}`;
      let mat = cache.get(id);
      if (!mat) {
        mat = this.roomMaterial(src, lm ? (maps.get(lm) ?? null) : null, anisotropy, lm?.startsWith('tisch') ?? false);
        cache.set(id, mat);
        this.disposables.push(mat);
        if (picture) this.pictures.add(picture, mat as THREE.MeshStandardNodeMaterial, anisotropy);
      }
      mesh.material = mat;
      const m = mat as THREE.MeshPhysicalMaterial;
      const glows = m.emissive && m.emissive.getHex() !== 0 && m.emissiveIntensity > 0.5 && !m.emissiveMap;
      const extras = extrasOf(mesh);
      mesh.receiveShadow = true;
      mesh.castShadow = extras['castShadow'] !== false && !mat.transparent && !glows;
      mesh.layers.set(ROOM_LAYER);
      if (glassMode.simple) commonLayout(mesh.geometry);
      if (mesh.geometry.attributes['uv1'] === undefined && lm) console.warn(`[render] ${mesh.name}: Lightmap „${lm}“ ohne zweite UV`);
    });
    root.updateMatrixWorld(true);
    root.traverse((o) => { o.matrixAutoUpdate = false; });
    this.room.add(root);
  }

  private roomMaterial(src: THREE.MeshStandardMaterial, lightMap: THREE.Texture | null, anisotropy: number, table: boolean): THREE.Material {
    const physical = (src as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial === true;
    const m = physical ? new THREE.MeshPhysicalNodeMaterial() : new THREE.MeshStandardNodeMaterial();
    copyMaterial(m, src);
    const textures = [...texturesOf(m)];
    for (const t of textures) t.anisotropy = anisotropyFor(m, t, anisotropy);
    this.disposables.push(...textures);
    freeAfterUpload(textures);
    if ((m as THREE.MeshPhysicalNodeMaterial).transmission > 0) m.transparent = true;
    if (glassMode.simple) {
      fillMaps(m, false);
      m.forceSinglePass = true; // back and front of a pane in one go
    }
    applyGlassMode(m);
    m.userData['room'] = true;
    if (lightMap) {
      m.lightMap = lightMap;
      m.lightMapIntensity = Math.PI;
      (m as unknown as { lightMapNode: N }).lightMapNode = BAKED;
      // Corners are already dark in the lightmap; screen-space occlusion only adds the contact with moving parts. The
      // table top has nothing baked onto it, so there it counts in full.
      m.userData['aoStrength'] = table ? 1 : 0.5;
    }
    const kind = `${lightMap !== null}|${m.userData['aoStrength'] ?? ''}`;
    let env = this.kinds.get(kind);
    if (!env) this.kinds.set(kind, env = new RoomEnvNode(this, lightMap !== null));
    (m as unknown as { envNode: N }).envNode = env;
    (m as unknown as { lightsNode: N }).lightsNode = this.roomLights;
    return m;
  }

  /** Keeps the light list of the room in step with the pool. Call every frame before rendering. */
  syncLights(): void {
    if (this.key) this.roomLights.setLights([this.key.light, ...this.pool.active()]);
  }

  update(time: number, dt: number): void {
    this.pictures.update(dt);
    for (const f of this.fills) {
      if (!f.flicker) continue;
      f.light.intensity = f.base * (1 + f.flicker * 0.15 * (Math.sin(time * 11) * 0.6 + Math.sin(time * 27.3 + 1) * 0.4));
    }
    this.syncLights();
  }

  /** Frees the GPU memory of the current world. */
  unload(): void {
    disposeTree(this.room);
    this.room.clear();
    for (const d of this.disposables) d.dispose();
    this.disposables = [];
    this.pictures.clear();
    for (const f of this.fills) {
      f.light.removeFromParent();
      f.light.dispose();
    }
    this.fills = [];
    this.key?.dispose();
    this.key = null;
    this.pmrem.value = this.black;
    this.reflections?.dispose();
    this.reflections = null;
    this.outside.value = this.black;
    this.sky.visible = false;
    this.pano?.dispose();
    this.pano = null;
    this.source = '';
    this.config = null;
  }

  dispose(): void {
    this.token++;
    this.unload();
    this.room.removeFromParent();
    this.sky.removeFromParent();
    this.sky.geometry.dispose();
    (this.sky.material as THREE.Material).dispose();
    this.black.dispose();
    this.pictures.dispose();
    this.table.dispose();
    this.ktx2.dispose();
  }

  private url(world: string, file: string): string {
    return import.meta.env.BASE_URL + datei(`envs/${world}/${file}`);
  }

  private texture(url: string): Promise<THREE.Texture> {
    if (url.endsWith('.ktx2')) return this.ktx2.loadAsync(url).then((t) => {
      t.minFilter = (t.mipmaps?.length ?? 0) > 1 ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
      t.magFilter = THREE.LinearFilter;
      return t;
    });
    if (/\.(exr|hdr)$/.test(url)) return loadHdr(url);
    return new THREE.TextureLoader().loadAsync(url);
  }
}

function extrasOf(o: THREE.Object3D): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (let p: THREE.Object3D | null = o; p; p = p.parent) for (const k in p.userData) if (!(k in out)) out[k] = p.userData[k];
  return out;
}

const lightmapOf = (o: THREE.Object3D): string | null => (extrasOf(o)['lightmap'] as string | null | undefined) || null;

/** Copies a GLTF material into a node material of the matching kind. */
export function copyMaterial(to: THREE.Material, from: THREE.Material): void {
  const target = to as unknown as Record<string, unknown>;
  const source = from as unknown as Record<string, unknown>;
  for (const k in source) {
    if (/^(is[A-Z].*|_.*|id|uuid|type|version|userData)$/.test(k) || typeof source[k] === 'function') continue;
    if (source[k] === undefined) continue;
    const cur = target[k] as { copy?(v: unknown): void; isTexture?: boolean } | null | undefined;
    const v = source[k] as { isColor?: boolean; isVector2?: boolean } | null;
    if (cur && v && (v.isColor || v.isVector2) && cur.copy) cur.copy(v);
    else target[k] = v;
  }
  // Accessor-backed physical properties are not enumerable on the instance.
  for (const k of ['clearcoat', 'transmission', 'sheen', 'anisotropy', 'iridescence', 'dispersion']) {
    if (typeof source[k] === 'number') target[k] = source[k];
  }
  to.userData = { ...from.userData };
  to.name = from.name;
}

/** On the tablet only colour is worth the full number of samples at grazing angles. */
export const anisotropyFor = (m: THREE.Material, t: THREE.Texture, most: number): number =>
  glassMode.simple && t !== (m as THREE.MeshStandardMaterial).map ? Math.min(2, most) : most;

export function* texturesOf(m: THREE.Material): Generator<THREE.Texture> {
  for (const v of Object.values(m)) if (v && (v as THREE.Texture).isTexture) yield v as THREE.Texture;
}

function disposeTree(root: THREE.Object3D): void {
  root.traverse((o) => (o as THREE.Mesh).isMesh && (o as THREE.Mesh).geometry.dispose());
}

/** The dev server answers unknown paths with index.html, so the status code alone does not prove anything. */
async function fetchJson<X>(url: string): Promise<X | null> {
  const r = await fetch(url);
  if (!r.ok || (r.headers.get('content-type') ?? '').includes('html')) return null;
  return (await r.json()) as X;
}
