import * as THREE from 'three/webgpu';
import { T } from './engine-tsl.ts';
import type { N } from './engine-tsl.ts';

/**
 * Two materials share a shader only if they have the same kinds of maps and the same vertex format; colours and other
 * values do not matter. Files come in all varieties: here a normal map is missing, there the texture coordinates are
 * packed differently. The tablet takes about a tenth of a second per shader, so for it everything that can be told apart
 * only by such accidents is brought into one form. The picture stays the same.
 */

const texel = (r: number, g: number, b: number): THREE.DataTexture => {
  const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.needsUpdate = true;
  return t;
};
let white: THREE.Texture | undefined;
let flat: THREE.Texture | undefined;

/** Call before the first material. */
export function commonMaps(etc2: boolean): void {
  white = texel(255, 255, 255);
  if (!etc2) return void (flat = texel(128, 128, 255));
  // three also compares the format of normal maps, and nearly all of them arrive as ETC2: one block of it, all (127, 127, 250).
  flat = new THREE.CompressedTexture([{ data: new Uint8Array([0x80, 0x80, 0xf8, 0x26, 0xff, 0xff, 0x00, 0x00]), width: 4, height: 4 }], 4, 4, THREE.RGB_ETC2_Format);
  flat.wrapS = flat.wrapT = THREE.RepeatWrapping;
  flat.magFilter = THREE.LinearFilter;
  flat.minFilter = THREE.LinearMipmapLinearFilter;
  flat.needsUpdate = true;
}

/** glTF keeps occlusion, roughness and metalness in one picture; three would read it once for each of them. */
const PACKED = T.materialReference('roughnessMap', 'texture');
const ROUGHNESS = T.materialReference('roughness', 'float').mul(PACKED.g);
const METALNESS = T.materialReference('metalness', 'float').mul(PACKED.b);
const OCCLUSION = PACKED.r.sub(1).mul(T.materialReference('aoMapIntensity', 'float')).add(1);

/** Adds the maps that the material lacks, with a single texel that changes nothing, and reads each picture only once. */
export function fillMaps(m: THREE.MeshStandardNodeMaterial, occlusion: boolean): void {
  if (!white || !flat) throw new Error('commonMaps() fehlt');
  const n = m as N;
  m.map ??= white;
  m.normalMap ??= flat;
  m.roughnessMap ??= white;
  m.metalnessMap ??= white;
  if (m.metalnessMap === m.roughnessMap) {
    n.roughnessNode ??= ROUGHNESS;
    n.metalnessNode ??= METALNESS;
    if (occlusion && (!m.aoMap || m.aoMap === m.roughnessMap)) {
      if (!m.aoMap) m.aoMapIntensity = 0;
      m.aoMap = m.roughnessMap;
      n.aoNode ??= OCCLUSION;
    }
  }
  if (occlusion) m.aoMap ??= white;
  if (m.emissive.getHex() !== 0) m.emissiveMap ??= white;
  // Numbers count as zero or not zero.
  m.metalness ||= 1e-6;
  m.roughness ||= 1e-6;
}

/** The same for the material of a part. */
export function shareShader(m: THREE.Material): void {
  m.forceSinglePass = true;
  const s = m as THREE.MeshStandardNodeMaterial;
  if (!s.isMeshStandardNodeMaterial || (s as THREE.MeshPhysicalNodeMaterial).isMeshPhysicalNodeMaterial || m.transparent || !s.map) return;
  fillMaps(s, true);
  s.side = THREE.DoubleSide;
}

const done = new WeakSet<THREE.BufferGeometry>();

/** Normals as 16-bit integers, texture coordinates as floats, tangents from the derivatives of the picture. */
export function commonLayout(g: THREE.BufferGeometry): void {
  if (done.has(g)) return;
  done.add(g);
  const { uv, normal } = g.attributes;
  g.deleteAttribute('tangent');
  if (uv && !(uv.array instanceof Float32Array)) {
    const a = new Float32Array(uv.count * 2);
    for (let i = 0; i < uv.count; i++) a.set([uv.getX(i), uv.getY(i)], i * 2);
    g.setAttribute('uv', new THREE.BufferAttribute(a, 2));
  }
  if (normal?.array instanceof Int8Array) {
    const a = new Int16Array(normal.count * 4); // vertex data has to be aligned to four bytes
    for (let i = 0; i < normal.count; i++) {
      a[i * 4] = Math.round(normal.getX(i) * 32767);
      a[i * 4 + 1] = Math.round(normal.getY(i) * 32767);
      a[i * 4 + 2] = Math.round(normal.getZ(i) * 32767);
    }
    g.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(a, 4), 3, 0, true));
  }
}

/**
 * A value that every material has for itself although all of them use the same nodes. A `T.uniform()` of its own would
 * give every copy of a part its own shader to write (a twentieth of a second each on a tablet); with `perMaterial()` the
 * nodes are made once per module and look the value up in the material that is being drawn:
 *
 *     const HEAT = lookUp('_heat', 'float');                // once, outside of the class
 *     m.emissiveNode = GLOW_NODES_USING_HEAT;
 *     const heat = perMaterial(m, '_heat', 0); heat.value = 1;
 *
 * Names start with an underscore. Not copied by material.clone().
 */
export function perMaterial<V>(m: THREE.Material, name: `_${string}`, value: V): { value: V } {
  const o = m as unknown as Record<string, V>;
  o[name] = value;
  return {
    get value() {
      return o[name]!;
    },
    set value(v: V) {
      o[name] = v;
    },
  };
}
export const lookUp = (name: `_${string}`, type: 'float' | 'vec2' | 'vec3' | 'color'): N => T.materialReference(name, type);
