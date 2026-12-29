import * as THREE from 'three/webgpu';
import { lookUp, perMaterial } from './engine-common.ts';
import { T } from './engine-tsl.ts';
import type { N } from './engine-tsl.ts';
import { anisotropyFor, copyMaterial, texturesOf } from './environment.ts';

/** Fades transparent things where they touch opaque ones, so that smoke and flames never show a hard cut line. */
class SoftFadeNode extends THREE.Node {
  static get type(): string {
    return 'SoftFadeNode';
  }
  constructor(private distance: number) {
    super('float');
  }
  override isCacheable(): boolean {
    return false;
  }
  override setup(builder: N): N {
    const depth = builder.context.sceneDepth as N | undefined;
    if (!depth) {
      // The forward pass of the tablet has no depth to read; most effects meet the table, and that is a plane.
      const y = T.positionWorld.y;
      return builder.context.tableShadow ? y.lessThan(-0.02).select(1, y.div(this.distance).clamp(0, 1)) : T.float(1);
    }
    const behind = T.perspectiveDepthToViewZ(depth.sample(T.screenUV).r, T.cameraNear, T.cameraFar);
    return T.positionView.z.sub(behind).div(this.distance).clamp(0, 1);
  }
}
/** TSL factor 0…1: how far (relative to `distance` metres) the fragment is in front of the nearest opaque surface. */
export const softFade = (distance = 0.03): N => new SoftFadeNode(distance);

/** The velocity target keeps what is behind an effect: flames have no motion vectors of their own. */
const KEEP_VELOCITY = T.mrt({ velocity: T.vec4(0) });

export interface EffectOptions {
  /** TSL vec3: emitted (additive) or reflected (normal blending) light. */
  color: N;
  /** TSL float 0…1. Multiplied by the soft fade. */
  opacity?: N;
  /** Default true: light adds up. false = smoke, dust, confetti behind each other. */
  additive?: boolean;
  /** Metres over which the effect fades at intersections; 0 switches it off. */
  soft?: number;
  side?: THREE.Side;
  /** TSL vec3, local space. */
  position?: N;
}

/**
 * Material for flames, sparks, smoke, glow, light cones: unlit, transparent, no depth writes, no motion vectors, soft at
 * intersections. Use `markEffect()` on the object as well.
 */
export function effectMaterial(o: EffectOptions): THREE.MeshBasicNodeMaterial {
  const m = new THREE.MeshBasicNodeMaterial();
  setupEffect(m, o);
  return m;
}

/** The same for camera-facing sprites (`new THREE.Sprite(m)`, `sprite.count = n` for instances). */
export function effectSprite(o: EffectOptions & { scale?: N; rotation?: N }): THREE.SpriteNodeMaterial {
  const m = new THREE.SpriteNodeMaterial();
  setupEffect(m, o);
  if (o.scale) (m as N).scaleNode = o.scale;
  if (o.rotation) (m as N).rotationNode = o.rotation;
  return m;
}

function setupEffect(m: THREE.NodeMaterial, o: EffectOptions): void {
  const n = m as N;
  const soft = o.soft ?? 0.03;
  n.colorNode = o.color;
  n.opacityNode = soft > 0 ? (o.opacity ?? T.float(1)).mul(softFade(soft)) : (o.opacity ?? T.float(1));
  if (o.position) n.positionNode = o.position;
  n.mrtNode = KEEP_VELOCITY;
  m.transparent = true;
  m.depthWrite = false;
  m.fog = false;
  m.side = o.side ?? THREE.FrontSide;
  if (o.additive !== false) m.blending = THREE.AdditiveBlending;
}

/** Draw order inside the transparent pass: glass first, then smoke, then everything that glows. */
export const ORDER = { smoke: 5, fire: 6, sparks: 7 } as const;

/** Effects cast no shadow, cannot be picked and get no outline. */
export function markEffect<O extends THREE.Object3D>(obj: O): O {
  obj.traverse((o) => {
    o.castShadow = o.receiveShadow = false;
    o.raycast = () => {};
    o.userData['effect'] = true;
  });
  return obj;
}

export interface GlassOptions {
  color?: THREE.ColorRepresentation;
  /** Metres of glass that light passes through. Small for bulbs and bottles (walls), large for marbles and ice. */
  thickness?: number;
  ior?: number;
  roughness?: number;
  /** Metres after which the colour is fully tinted. */
  tint?: number;
  dispersion?: number;
  iridescence?: number;
  /** Something glows or burns inside (bulb, lantern, bottle with a flame): effects behind the glass stay visible. */
  hollow?: boolean;
}

/**
 * Refraction needs a copy of the finished opaque picture. The tablet cannot afford it: there, glass is blended with what
 * is behind it, with its own tint and full highlights. Set by the engine; views never need to care.
 */
export const glassMode = { simple: false };

interface Refracting { transmission: number; node: unknown; color: number; blending: THREE.Blending; opacityNode: unknown }

/** Brings a glass material in line with `glassMode`. Safe to call again at any time. */
export function applyGlassMode(m: THREE.Material): void {
  const p = m as THREE.MeshPhysicalNodeMaterial;
  const n = p as N;
  const refracts = p.transmission > 0 || Boolean(n.transmissionNode);
  const saved = p.userData['refracting'] as Refracting | undefined;
  if (glassMode.simple ? !refracts : !saved) return;
  if (!glassMode.simple) {
    if (!saved) return;
    p.transmission = saved.transmission;
    n.transmissionNode = saved.node;
    p.color.setHex(saved.color);
    p.blending = saved.blending;
    n.opacityNode = saved.opacityNode;
    delete p.userData['refracting'];
  } else {
    // A view may add its transmissionNode after makeGlass(): then this is the second visit.
    const node = n.transmissionNode as N;
    n.transmissionNode = null;
    if (saved) {
      saved.node = node;
      n.opacityNode = T.mix(T.float(1), n.opacityNode, node);
      p.needsUpdate = true;
      return;
    }
    p.userData['refracting'] = { transmission: p.transmission, node, color: p.color.getHex(), blending: p.blending, opacityNode: n.opacityNode } satisfies Refracting;
    const depth = Number.isFinite(p.attenuationDistance) && p.attenuationDistance > 0 ? 1 - Math.exp(-p.thickness / p.attenuationDistance) : 0;
    const body = THREE.MathUtils.clamp(0.08 + 0.35 * depth + 0.5 * p.roughness, 0.08, 0.8) * p.transmission + (1 - p.transmission);
    const edge = T.normalView.dot(T.positionViewDirection).abs().oneMinus().pow(3);
    p.color.multiply(p.attenuationColor);
    p.transmission = 0;
    // Without highlights it is no body but a lens in the air (pressure wave): a faint rim, thinner with the lens.
    const air = p.specularIntensity === 0;
    const glass = air ? edge.mul(T.materialThickness.mul(4).min(0.35)) : T.mix(T.float(body), T.float(Math.max(body, 0.7)), edge);
    n.opacityNode = node ? T.mix(T.float(1), glass, node) : glass;
    // The colour is not scaled by the opacity, or highlights would be as thin as the glass.
    p.color.multiplyScalar(air ? 0.3 : body * (0.3 + 0.7 * Math.min(1, p.roughness * 2)));
    p.blending = THREE.CustomBlending;
    p.blendSrc = THREE.OneFactor;
    p.blendDst = THREE.OneMinusSrcAlphaFactor;
  }
  p.needsUpdate = true;
}

export function applyGlassModeTo(root: THREE.Object3D): void {
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    if (m) for (const x of Array.isArray(m) ? m : [m]) applyGlassMode(x);
  });
}

/** Real refraction of what is behind it (opaque things only). */
export function makeGlass(o: GlassOptions = {}): THREE.MeshPhysicalNodeMaterial {
  const m = new THREE.MeshPhysicalNodeMaterial();
  m.name = 'Glas';
  m.color.set(0xffffff);
  m.roughness = o.roughness ?? 0.02;
  m.metalness = 0;
  m.transmission = 1;
  m.thickness = o.thickness ?? 0.004;
  m.ior = o.ior ?? 1.5;
  m.attenuationColor.set(o.color ?? 0xffffff);
  m.attenuationDistance = o.tint ?? (o.color === undefined ? Infinity : 0.05);
  m.dispersion = o.dispersion ?? 0;
  m.iridescence = o.iridescence ?? 0;
  m.transparent = true;
  m.depthWrite = o.hollow !== true;
  applyGlassMode(m);
  return m;
}

/**
 * GLB materials are shared by all copies of a part. Call this before changing one of them for a single instance (glow,
 * soot, melting). Dispose the result in the view's dispose().
 */
export function ownMaterial<M extends THREE.Material = THREE.MeshStandardNodeMaterial>(mesh: THREE.Mesh): M {
  if (mesh.userData['ownMaterial'] !== true) {
    mesh.material = (mesh.material as THREE.Material).clone();
    mesh.userData['ownMaterial'] = true;
  }
  return mesh.material as M;
}

const GLOW: N = lookUp('_glowColor', 'color').mul(lookUp('_glow', 'float'));

export interface Glow {
  /** Brightness; animate it freely. 1 ≈ paper in the sun, 5 = glowing dial, 15 = lamp shade, 60 = filament or flame core. */
  strength: number;
  readonly color: THREE.Color;
}

/** Makes a mesh emit light (looks bright and blooms, but lights nothing: take ctx.lights for that). Off at the start. */
export function makeGlow(mesh: THREE.Mesh, color: THREE.ColorRepresentation, mask: N = null): Glow {
  const m = ownMaterial(mesh);
  mesh.castShadow = false; // it may sit right inside the light that it represents
  const tint = perMaterial(m, '_glowColor', new THREE.Color(color));
  const strength = perMaterial(m, '_glow', 0);
  (m as N).emissiveNode = mask ? GLOW.mul(mask) : GLOW;
  m.needsUpdate = true;
  return {
    color: tint.value,
    get strength() {
      return strength.value;
    },
    set strength(v: number) {
      strength.value = v;
    },
  };
}

/**
 * Turns a material from a GLB into what the renderer expects: node material, sharp textures at grazing angles, glass in
 * the transparent pass. Called once per model file for every material; views only need it for materials they make from
 * plain three.js classes.
 */
export function tuneMaterial(src: THREE.Material, anisotropy = 8): THREE.Material {
  const s = src as THREE.MeshPhysicalMaterial;
  let m: THREE.Material = src;
  if (s.isMeshStandardMaterial && !(src as N).isNodeMaterial) {
    m = s.isMeshPhysicalMaterial ? new THREE.MeshPhysicalNodeMaterial() : new THREE.MeshStandardNodeMaterial();
    copyMaterial(m, src);
  }
  for (const t of texturesOf(m)) t.anisotropy = glassMode.simple ? anisotropyFor(m, t, anisotropy) : Math.max(t.anisotropy, anisotropy);
  const p = m as THREE.MeshPhysicalNodeMaterial;
  if (p.transmission > 0) {
    // Only transparent materials are drawn after the opaque image they refract, and are kept out of AO and reflections.
    p.transparent = true;
    p.depthWrite = !p.userData['hohl'];
    applyGlassMode(p);
  }
  return m;
}

const isGlassy = (m: THREE.Material): boolean =>
  (m as THREE.MeshPhysicalMaterial).transmission > 0.2 || m.userData['refracting'] !== undefined || (m.transparent && m.opacity < 0.75);

/** Glass and ice throw a light shadow (see KeyShadow) and none at all in the light of flames. The engine calls it for views. */
export function settleGlass(root: THREE.Object3D): void {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m.userData['effect']) return;
    for (const x of Array.isArray(m.material) ? m.material : [m.material]) applyGlassMode(x);
    if (!m.castShadow) return;
    if (!(Array.isArray(m.material) ? m.material : [m.material]).every(isGlassy)) return;
    m.castShadow = false;
    m.userData['glassShadow'] = true;
  });
}

// --- ghost ---------------------------------------------------------------------------------------------------------

/** Translucent preview of a part: rim light, a slowly climbing band of light, no inner surfaces. Colours are uniforms. */
export class Hologram {
  readonly color = T.uniform(new THREE.Color());
  readonly strength = T.uniform(1);
  private skin: THREE.MeshBasicNodeMaterial;
  private depth: THREE.MeshBasicNodeMaterial;
  private made: THREE.Mesh[] = [];

  constructor(time: N) {
    this.depth = new THREE.MeshBasicNodeMaterial();
    this.depth.name = 'Vorschau Tiefe';
    this.depth.colorWrite = false;
    this.depth.transparent = true;
    this.skin = effectMaterial({ color: T.vec3(0), additive: false, soft: 0 });
    this.skin.name = 'Vorschau';
    const n = this.skin as N;
    const facing = T.normalView.normalize().dot(T.positionViewDirection).abs();
    const rim = facing.oneMinus().pow(2.5);
    // One soft band of light climbs through the part every two seconds. Fine lines would flicker in the distance.
    const at = T.positionWorld.y.mul(2.2).sub(time.mul(0.5)).fract();
    const band = at.smoothstep(0.55, 0.96).mul(at.smoothstep(1, 0.96));
    const light = T.normalWorld.y.mul(0.5).add(0.5);
    n.colorNode = this.color.mul(light.mul(0.45).add(0.3).add(rim.mul(1.8)).add(band.mul(0.45))).mul(this.strength);
    n.opacityNode = rim.mul(0.6).add(0.26).add(band.mul(0.16)).clamp(0, 0.9);
    this.skin.depthFunc = THREE.LessEqualDepth;
    this.skin.polygonOffset = true;
    this.skin.polygonOffsetFactor = -1;
    this.skin.polygonOffsetUnits = -2;
    this.set(true);
  }

  set(valid: boolean): void {
    (this.color.value as THREE.Color).set(valid ? 0x8fe3ff : 0xff5a3c);
  }

  apply(roots: THREE.Object3D[]): void {
    this.clear();
    const meshes: THREE.Mesh[] = [];
    for (const r of roots) r.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && !m.userData['effect'] && !m.userData['ghostDepth']) meshes.push(m);
      if (o.userData['effect']) o.visible = false;
    });
    for (const m of meshes) {
      m.castShadow = false;
      m.raycast = () => {};
      m.material = this.skin;
      m.renderOrder = 11;
      // Writes depth first so that the back of the part does not shine through its front.
      const d = m.clone(false);
      d.userData = { ghostDepth: true };
      d.material = this.depth;
      d.renderOrder = 10;
      d.position.set(0, 0, 0);
      d.quaternion.identity();
      d.scale.set(1, 1, 1);
      d.matrixAutoUpdate = true;
      m.add(d);
      this.made.push(d);
    }
  }

  clear(): void {
    for (const d of this.made) d.removeFromParent();
    this.made = [];
  }

  dispose(): void {
    this.clear();
    this.skin.dispose();
    this.depth.dispose();
  }
}
