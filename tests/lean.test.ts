import * as THREE from 'three/webgpu';
import { frameGroup, uniform, vec3 } from 'three/tsl';
import { describe, expect, it, vi } from 'vitest';
import { KNOWN, lean, sharedGroups } from '../src/render/engine-lean.ts';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/** A graphics card that draws nothing, but writes down everything three tells it. */
function karte() {
  const log: string[] = [];
  let zahl = 0;
  const ding = (art: string, d: N = {}): N => ({ name: `${art}${++zahl}`, label: d?.label, size: d?.size, width: d?.size?.width ?? 1, height: d?.size?.height ?? 1, destroy: () => log.push(`weg ${art}`) });
  const bytes = (a: N, from = 0, size?: number): string => {
    const einheit = ArrayBuffer.isView(a) && !(a instanceof DataView) ? (a as N).BYTES_PER_ELEMENT : 1;
    const start = (a.byteOffset ?? 0) + from * einheit, laenge = size === undefined ? a.byteLength - from * einheit : size * einheit;
    return [...new Uint8Array(a.buffer ?? a, start, laenge)].join(',');
  };
  const pass = (art: string): N => new Proxy({}, {
    get: (_o, was) => (...a: N[]) => { log.push(`${art}.${String(was)} ${a.map((x) => x?.name ?? x).join(' ')}`); },
  });
  const device: N = {
    limits: { maxColorAttachmentBytesPerSample: 32, minUniformBufferOffsetAlignment: 256, maxUniformBufferBindingSize: 65536, maxStorageBuffersPerShaderStage: 8 },
    features: new Set(), lost: new Promise(() => {}), addEventListener() {}, pushErrorScope() {}, popErrorScope: async () => null, destroy() {},
    createCommandEncoder: () => ({ beginRenderPass: () => pass('bild'), beginComputePass: () => pass('rechnen'), finish: () => 'puffer', copyTextureToTexture() {}, copyBufferToBuffer() {} }),
    createBuffer: (d: N) => {
      const inhalt = new ArrayBuffer(d.size), b = ding('speicher', d);
      return { ...b, getMappedRange: () => inhalt, unmap: () => log.push(`${b.name} ${bytes(inhalt)}`) };
    },
    createTexture: (d: N) => { const t = ding('textur', d); return { ...t, format: d.format, createView: () => ({ name: `sicht ${t.name}` }) }; },
    createSampler: (d: N) => ding('abtaster', d),
    createShaderModule: (d: N) => ding('modul', d),
    createBindGroupLayout: (d: N) => ding('plan', d), createPipelineLayout: (d: N) => ding('plan', d),
    createBindGroup: (d: N) => { const g = ding('gruppe', d); log.push(`${g.name}: ${d.entries.map((e: N) => e.resource.buffer?.name ?? e.resource.name).join(' ')}`); return g; },
    createRenderPipeline: (d: N) => ding('ablauf', d), createRenderPipelineAsync: async (d: N) => ding('ablauf', d),
    queue: {
      submit: () => log.push('ab'), onSubmittedWorkDone: async () => {},
      writeBuffer: (b: N, at: number, a: N, from?: number, size?: number) => log.push(`${b.name}@${at} ${bytes(a, from, size)}`),
      writeTexture: (d: N, a: N) => log.push(`${d.texture.name} ${bytes(a)}`), copyExternalImageToTexture: (_q: N, d: N) => log.push(`${d.texture.name} Bild`),
    },
  };
  const canvas: N = { width: 64, height: 32, style: {}, addEventListener() {}, removeEventListener() {}, setAttribute() {} };
  canvas.getContext = () => ({ canvas, configure() {}, unconfigure() {}, getCurrentTexture: () => device.createTexture({ label: 'Leinwand', size: { width: 64, height: 32 }, format: 'bgra8unorm' }) });
  return { device, canvas, log };
}

// Three's clock asks for the next picture, but here every picture is drawn by hand.
vi.stubGlobal('self', { requestAnimationFrame: () => 0, cancelAnimationFrame() {} });
vi.stubGlobal('GPUTextureUsage', { COPY_SRC: 1, COPY_DST: 2, TEXTURE_BINDING: 4, STORAGE_BINDING: 8, RENDER_ATTACHMENT: 16 });
vi.stubGlobal('GPUBufferUsage', { MAP_READ: 1, MAP_WRITE: 2, COPY_SRC: 4, COPY_DST: 8, INDEX: 16, VERTEX: 32, UNIFORM: 64, STORAGE: 128, INDIRECT: 256, QUERY_RESOLVE: 512 });
vi.stubGlobal('GPUShaderStage', { VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 });
vi.stubGlobal('GPURenderBundleEncoder', class {});
vi.stubGlobal('navigator', { gpu: { getPreferredCanvasFormat: () => 'bgra8unorm' } });
vi.stubGlobal('GPUColorWrite', { RED: 1, GREEN: 2, BLUE: 4, ALPHA: 8, ALL: 15 });

const bild = (n: number): THREE.DataTexture => {
  const t = new THREE.DataTexture(new Uint8Array(16).fill(n), 2, 2);
  t.needsUpdate = true;
  return t;
};

/** A few pictures of a scene in which something else changes every time, as told to the card. */
async function film(schlank: boolean): Promise<string[]> {
  const { device, canvas, log } = karte();
  const r = new THREE.WebGPURenderer({ canvas, device, antialias: false } as N) as N;
  await r.init();
  if (schlank) lean(r);
  r.shadowMap.enabled = true;
  const s = new THREE.Scene(), kamera = new THREE.PerspectiveCamera(50, 2, 0.1, 10), sonne = new THREE.DirectionalLight();
  kamera.position.z = 3;
  sonne.position.set(1, 2, 3);
  sonne.castShadow = true;
  const holz = new THREE.MeshStandardNodeMaterial({ map: bild(1), roughnessMap: bild(2) }), lack = new THREE.MeshStandardNodeMaterial({ color: 0xff0000 });
  const [jeBild, jeGang, jeDing] = [uniform(0).setGroup(frameGroup), uniform(0), uniform(0)];
  const oft = { bild: 0, gang: 0, ding: 0, unfertig: 0 };
  jeBild.onFrameUpdate(() => ++oft.bild);
  jeGang.onRenderUpdate(() => ++oft.gang);
  jeDing.onObjectUpdate((_f: N, self: N) => (oft.ding++, self.value));
  // It says every time that it is not done yet, and so every object has to ask it again.
  const unfertig = Object.assign(uniform(0.5), { updateType: THREE.NodeUpdateType.RENDER, update: () => (oft.unfertig++, false) });
  lack.roughnessNode = unfertig;
  lack.colorNode = vec3(jeBild, jeGang, jeDing);
  const kasten = new THREE.BoxGeometry(), tuch = new THREE.PlaneGeometry();
  (tuch.getAttribute('position') as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
  const teile: THREE.Mesh[] = [new THREE.Mesh(kasten, holz), new THREE.Mesh(kasten, lack), new THREE.Mesh(tuch, holz), new THREE.Mesh(new THREE.SphereGeometry(1, 4, 3), lack)];
  for (const [i, t] of teile.entries()) {
    t.position.x = i - 1.5;
    t.castShadow = t.receiveShadow = true;
    s.add(t);
  }
  // Shares its vertices with the box.
  const halb = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(kasten.attributes)) halb.setAttribute(name, a);
  const zwilling = new THREE.Mesh(halb, lack);
  s.add(sonne, new THREE.AmbientLight());
  const vorher = new THREE.RenderTarget(16, 16, { type: THREE.HalfFloatType }), nachher = new THREE.RenderTarget(8, 8, { type: THREE.HalfFloatType });
  const auf = (ziel: THREE.RenderTarget | null): void => { r.setRenderTarget(ziel); r.render(s, kamera); };
  const kante = (g: THREE.BufferGeometry, x: number): void => { g.getAttribute('position').setX(0, x); g.getAttribute('position').needsUpdate = true; };
  const schritte: (() => void)[] = [
    () => {}, () => {},
    () => { teile[0]!.position.y = 0.3; },
    () => { kamera.position.x = 0.5; },
    () => { sonne.position.x = -1; sonne.intensity = 2; },
    () => { lack.metalness = 0.2; holz.color.set(0x00ff00); },
    () => { holz.map!.needsUpdate = true; },
    () => { holz.map = bild(3); },
    () => {},
    () => { holz.roughnessMap = bild(4); },
    () => { s.add(zwilling); },
    () => {},
    () => { halb.dispose(); s.remove(zwilling); },
    () => {},
    () => { kante(kasten, 0.7); },
    () => { kante(tuch, 0.7); },
    () => { kasten.index!.needsUpdate = true; },
    () => { teile[3]!.geometry = kasten; },
    () => { teile[1]!.material = holz; },
    () => { teile[2]!.visible = false; },
    () => { teile[2]!.visible = true; holz.map!.dispose(); },
    () => { kasten.dispose(); },
    () => { s.add(new THREE.PointLight()); },
    () => { teile[0]!.geometry = new THREE.TorusGeometry(1, 0.2, 3, 4); },
    () => { lack.wireframe = true; lack.needsUpdate = true; teile[1]!.material = lack; },
    () => {}, () => {},
  ];
  for (const [i, tu] of schritte.entries()) {
    tu();
    log.push(`--- ${i}`);
    r._nodes.nodeFrame.update();
    if (i % 3 === 2) auf(vorher);
    auf(null);
    if (i % 5 === 4) auf(nachher);
    log.push(JSON.stringify(oft));
  }
  return log;
}

describe('Fragen, die three je Gegenstand stellt', () => {
  it('kennt die Fassung von three, die hier läuft', () => {
    expect(THREE.REVISION).toBe(KNOWN);
  });
  it('sagt der Karte Wort für Wort dasselbe wie three', async () => {
    const three = await film(false), schlank = await film(true);
    expect(three.length).toBeGreaterThan(1500);
    expect(schlank).toEqual(three);
  });
  it('hält die Kopie einer Gruppe nicht für schon gesendet', () => {
    const nodes: N = {}, gruppe: N = { groupNode: { updateType: THREE.NodeUpdateType.RENDER, version: 1 } };
    sharedGroups(nodes);
    expect([nodes.updateGroup(gruppe), nodes.updateGroup(gruppe)]).toEqual([true, false]);
    const kopie = { ...gruppe };
    expect([nodes.updateGroup(kopie), nodes.updateGroup(kopie), nodes.updateGroup(gruppe)]).toEqual([true, false, false]);
  });
});
