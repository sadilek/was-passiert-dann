import * as THREE from 'three/webgpu';
import type { N } from './engine-tsl.ts';

/** The version of three whose inner workings are known here. With any other one, everything stays as three does it. */
export const KNOWN = '188';

/**
 * Before three draws an object it asks whether any of its textures, vertices and shared values have changed since the last
 * time. In a big machine that is five hundred times a frame, for the picture and the shadow maps, and the answer is almost
 * always no. On the tablet these questions were half of all JavaScript, 23,000 look-ups in weak maps per frame.
 *
 * Here they are asked in a cheaper way: what belongs to all objects of a pass once per pass, and for the rest the version
 * numbers are compared before anything is looked up. As soon as something has changed, three does it all by itself.
 */
export function lean(renderer: THREE.WebGPURenderer): void {
  const r = renderer as N;
  if (THREE.REVISION !== KNOWN || !r.backend?.isWebGPUBackend) return;
  sharedNodes(r._nodes);
  sharedGroups(r._nodes);
  unchangedBindings(r._bindings, r.backend);
  unchangedAttributes(r._geometries);
  sameFormats(r.backend);
}

/** What a node builder state knows about its nodes: those of all objects, and up to when they are done. */
interface Plan { all: N[]; own: N[]; common: N[]; frame: number; render: number }

const { FRAME, RENDER } = THREE.NodeUpdateType;

/**
 * Nodes that three updates once per frame or per pass are asked for by every single object. As soon as all of a shader are
 * done, only those that differ from object to object are left.
 */
export function sharedNodes(nodes: N): void {
  const plain = THREE.Node.prototype as N;
  const kinds = [
    { method: 'updateForRender', list: 'updateNodes', type: 'getUpdateType', one: 'updateNode', done: 'updateMap', plan: 'plan' },
    { method: 'updateBefore', list: 'updateBeforeNodes', type: 'getUpdateBeforeType', one: 'updateBeforeNode', done: 'updateBeforeMap', plan: 'planBefore' },
  ] as const;
  for (const { method, list, type, one, done, plan } of kinds) {
    const three = nodes[method];
    const common = (n: N): boolean => n.updateReference === plain['updateReference'] && n[type] === plain[type] && (n[type]() === FRAME || n[type]() === RENDER);
    nodes[method] = (object: N): void => {
      const state = object.getNodeBuilderState(), all = state[list] as N[];
      if (!all.length) return;
      let p = state[plan] as Plan | undefined;
      if (p?.all !== all) state[plan] = p = { all, own: all.filter((n) => !common(n)), common: all.filter(common), frame: -1, render: -1 };
      const f = nodes.getNodeFrameForRender(object);
      if (p.common.length && p.frame === f.frameId && p.render === f.renderId) {
        const { own } = p;
        // One of them may draw something itself, and then the frame speaks of other things.
        for (let i = 0; i < own.length; i++) nodes.getNodeFrameForRender(object)[one](own[i]);
        return;
      }
      three.call(nodes, object);
      // A node may say that it is not done and wants to be asked again.
      const at = nodes.nodeFrame;
      for (const n of p.common) {
        const seen = at[done].get(n);
        if (!seen || (n[type]() === FRAME ? seen.frameId !== at.frameId : seen.renderId !== at.renderId)) return;
      }
      [p.frame, p.render] = [at.frameId, at.renderId];
    };
  }
}

/** Uniforms that all objects share (camera, lights) have a version. It is noted at the group itself instead of in two weak maps. */
export function sharedGroups(nodes: N): void {
  nodes.updateGroup = (group: N): boolean => {
    const { groupNode } = group;
    if (groupNode.updateType === THREE.NodeUpdateType.OBJECT) return true;
    // A copy of a group takes the note along, but not what is in the buffer.
    if (group.seenBy === group && group.seenVersion === groupNode.version) return false;
    group.seenBy = group;
    group.seenVersion = groupNode.version;
    return true;
  };
}

/** The entries of a bind group by kind; `odd` if there is one that only three knows how to deal with. */
interface Parts { count: number; uniforms: N[]; textures: N[]; odd: boolean }

/** Textures that are still the same need no more than a look at their version. */
export function unchangedBindings(bindings: N, backend: N): void {
  const three = bindings._update;
  bindings._update = (group: N, all: N[]): void => {
    const list = group.bindings as N[];
    let p = group.parts as Parts | undefined;
    if (p?.count !== list.length) {
      group.parts = p = sort(list);
      p.uniforms.forEach(sharedRanges);
    }
    if (p.odd) return three.call(bindings, group, all);
    const { textures, uniforms } = p;
    for (let i = 0; i < textures.length; i++) {
      const b = textures[i], t = b.textureNode ? b.textureNode.value : b.texture;
      if (b.texture !== t || b.version !== t.version || t.isStorageTexture) return three.call(bindings, group, all);
    }
    for (let i = 0; i < uniforms.length; i++) {
      const b = uniforms[i];
      if (!bindings.nodes.updateGroup(b)) continue;
      if (b.update()) backend.updateBinding(b);
      if (b.updateRanges.length) b.clearUpdateRanges();
    }
  };
}

function sort(list: N[]): Parts {
  const uniforms = list.filter((b) => b.isUniformBuffer), textures = list.filter((b) => !b.isUniformBuffer && (b.isSampledTexture || b.isSampler));
  return { count: list.length, uniforms, textures, odd: uniforms.length + textures.length < list.length };
}

/** What has changed in the group of uniforms that is being sent. */
const RANGES: { start: number; count: number }[] = [];

/**
 * Every group remembers in a map of its own which places in its buffer have changed, although they are sent and forgotten at
 * once. In a big machine these were 70,000 objects, and the garbage collector had to visit each of them every time.
 */
function sharedRanges(group: N): void {
  if (!group._updateRangeCache) return;
  let kind = Object.getPrototypeOf(group);
  while (!Object.hasOwn(kind, 'addUniformUpdateRange')) kind = Object.getPrototypeOf(kind);
  kind.addUniformUpdateRange = addRange;
  kind.clearUpdateRanges = clearRanges;
  group._updateRangeCache = group._addedIndices = null;
}

function addRange(this: N, uniform: N): void {
  const ranges = this.updateRanges as typeof RANGES, range = RANGES[ranges.length] ??= { start: 0, count: 0 };
  range.start = uniform.offset;
  range.count = uniform.itemSize;
  ranges.push(range);
}

function clearRanges(this: N): void {
  this.updateRanges.length = 0;
}

/** What the card knew of the vertices of an object when it was last drawn. */
interface Known {
  geometry: N; list: N[]; index: N; indirect: N;
  /** Buffers in the order of `list`, then the index, and their versions. */
  buffers: N[]; versions: number[];
  /** Counts how often three has given up buffers. */
  gone: number;
  /** Some are sent with every pass, whatever their version. */
  always: boolean;
}

/** Vertices that have been sent already are noticed by their versions, all of an object at once. */
export function unchangedAttributes(geometries: N): void {
  const three = geometries.updateForRender, { attributes } = geometries;
  geometries.updateForRender = (object: N): void => {
    const { geometry } = object;
    let k = object.known as Known | undefined;
    if (k && (k.geometry !== geometry || k.list !== object.attributes || k.index !== geometry.index || k.indirect !== geometry.indirect)) k = undefined;
    if (k && !k.always && k.gone === attributes.disposeVersion) {
      const { buffers, versions } = k;
      let i = 0;
      while (i < buffers.length && buffers[i].version === versions[i]) i++;
      if (i === buffers.length) return;
    }
    three.call(geometries, object);
    k ??= object.known = know(object);
    k.gone = attributes.disposeVersion;
    for (let i = 0; i < k.buffers.length; i++) k.versions[i] = k.buffers[i].version;
  };
}

function know(object: N): Known {
  const { geometry, material } = object, list = object.attributes as N[], { index, indirect } = geometry;
  const buffers = [...list, ...(index ? [index] : [])].map((a) => (a.isInterleavedBufferAttribute ? a.data : a));
  return {
    geometry, list, index, indirect, buffers, versions: [], gone: -1,
    // A wireframe has an index of its own.
    always: !!indirect || material.wireframe || buffers.some((b) => b.usage === THREE.DynamicDrawUsage || b.isStorageBufferAttribute || b.isStorageInstancedBufferAttribute),
  };
}

/** Asked for every object, to be joined into a word: the formats of what is being drawn to. */
export function sameFormats(backend: N): void {
  const { utils } = backend, three = utils.getCurrentColorFormats;
  utils.getCurrentColorFormats = (context: N): string[] => {
    const { textures } = context;
    if (textures?.length !== 1) return three.call(utils, context);
    const known = context.formats as string[] | undefined, format = utils.getTextureFormatGPU(textures[0]) as string;
    if (known && known[0] === format) return known;
    const list = [format];
    list.join = () => format;
    return context.formats = list;
  };
}
