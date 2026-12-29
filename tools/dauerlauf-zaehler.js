// Runs in the page before the game does (tools/dauerlauf.ts) and counts whatever a game can forget to let go of: made
// minus destroyed, and for things without a destroy(), made minus collected by the garbage collector.
(() => {
  const n = {}, mehr = (k, d = 1) => { n[k] = (n[k] ?? 0) + d; };
  /** What the garbage collector took. A buffer or texture that goes this way was never destroyed. */
  const weg = new FinalizationRegistry(({ k, bytes, b }) => {
    mehr(k, -1);
    if (b) mehr(b, -bytes);
    if (/^(puffer|texturen)$/.test(k)) mehr(`${k}Vergessen`);
  });
  const folge = (o, k, bytes = 0, b = '') => {
    if (!o || typeof o !== 'object') return o;
    mehr(k);
    if (b) mehr(b, bytes);
    weg.register(o, { k, bytes, b }, o);
    return o;
  };
  const los = (o, k, bytes = 0, b = '') => {
    if (weg.unregister(o)) {
      mehr(k, -1);
      if (b) mehr(b, -bytes);
    }
  };
  const um = (klasse, methode, tu) => {
    const f = klasse?.prototype?.[methode];
    if (f) klasse.prototype[methode] = function (...a) { return tu(f.apply(this, a), a, this); };
  };

  // graphics card
  const G = globalThis;
  um(G.GPUDevice, 'createBuffer', (b) => folge(b, 'puffer', b.size, 'pufferBytes'));
  um(G.GPUBuffer, 'destroy', (r, _, b) => (los(b, 'puffer', b.size, 'pufferBytes'), r));
  um(G.GPUDevice, 'createTexture', (t) => folge(t, 'texturen'));
  um(G.GPUTexture, 'destroy', (r, _, t) => (los(t, 'texturen'), r));
  um(G.GPUTexture, 'createView', (v) => folge(v, 'texturansichten'));
  for (const [methode, k] of Object.entries({ createBindGroup: 'bindegruppen', createBindGroupLayout: 'bindelayouts', createPipelineLayout: 'pipelinelayouts', createShaderModule: 'shadermodule', createRenderPipeline: 'pipelines', createComputePipeline: 'pipelines', createSampler: 'sampler', createCommandEncoder: 'befehlskodierer', createRenderBundleEncoder: 'buendel' })) um(G.GPUDevice, methode, (o) => folge(o, k));
  um(G.GPUDevice, 'createRenderPipelineAsync', (p) => p.then((o) => folge(o, 'pipelines')));
  um(G.GPUDevice, 'createComputePipelineAsync', (p) => p.then((o) => folge(o, 'pipelines')));
  um(G.GPUAdapter, 'requestDevice', (p) => p.then((o) => folge(o, 'geraete')));

  /** Submissions the graphics card has not finished yet, and the most there were since the last question. */
  let abgaben = 0, stau = 0;
  um(G.GPUQueue, 'submit', (r, _, q) => {
    stau = Math.max(stau, ++abgaben);
    void q.onSubmittedWorkDone().then(() => { abgaben--; }, () => {});
    return r;
  });

  // sound
  for (const m of ['BufferSource', 'Gain', 'BiquadFilter', 'Panner', 'StereoPanner', 'Convolver', 'DynamicsCompressor', 'Analyser', 'Delay', 'Oscillator', 'WaveShaper']) um(G.BaseAudioContext, `create${m}`, (o) => folge(o, 'audioknoten'));
  const klang = (b) => folge(b, 'klaenge', b.length * b.numberOfChannels * 4, 'klangBytes');
  um(G.BaseAudioContext, 'createBuffer', klang);
  um(G.BaseAudioContext, 'decodeAudioData', (p) => p.then((b) => klang(b)));
  um(G.OfflineAudioContext, 'startRendering', (p) => p.then((b) => klang(b)));

  // pictures, workers, addresses, clocks
  const { createImageBitmap: male, Worker: Arbeiter, setInterval: takt, clearInterval: halt, requestAnimationFrame: bild } = G;
  if (male) G.createImageBitmap = (...a) => male(...a).then((b) => folge(b, 'bitmaps'));
  um(G.ImageBitmap, 'close', (r, _, b) => (los(b, 'bitmaps'), r));
  G.Worker = class extends Arbeiter { constructor(...a) { super(...a); folge(this, 'worker'); } terminate() { los(this, 'worker'); super.terminate(); } };
  const adressen = new Set(), { createObjectURL, revokeObjectURL } = URL;
  URL.createObjectURL = (o) => { const u = createObjectURL.call(URL, o); adressen.add(u); return u; };
  URL.revokeObjectURL = (u) => { adressen.delete(u); revokeObjectURL.call(URL, u); };
  const uhren = new Set();
  G.setInterval = (...a) => { const i = takt(...a); uhren.add(i); return i; };
  G.clearInterval = (i) => { uhren.delete(i); halt(i); };
  let offen = 0, bilder = 0;
  G.requestAnimationFrame = (f) => { offen++; return bild((t) => { offen--; f(t); }); };
  (function zaehl() { bilder++; bild(zaehl); })();

  // physics: Rapier lives in WebAssembly, where nothing is ever collected
  const { instantiate } = WebAssembly, speicher = [], welt = {};
  WebAssembly.instantiate = async (...a) => {
    const r = await instantiate(...a), e = (r.instance ?? r).exports;
    if (e.memory) speicher.push(new WeakRef(e.memory));
    if (!e.rawrigidbodyset_new) return r;
    const neu = { ...e };
    for (const [name, f] of Object.entries(e)) {
      const [, art] = /^raw(\w+)_new$/.exec(name) ?? /^__wbg_raw(\w+)_free$/.exec(name) ?? [];
      if (!art || typeof f !== 'function') continue;
      const d = name.endsWith('_new') ? 1 : -1;
      if (/^(rigidbodyset|colliderset|eventqueue|impulsejointset)$/.test(art)) neu[name] = (...x) => { welt[art] = (welt[art] ?? 0) + d; return f(...x); };
    }
    return { module: r.module, instance: { exports: neu } };
  };

  G.__zaehler = () => {
    const g = G.__game, e = g?.engine, r = e?.renderer, z = { ...n };
    Object.assign(z, {
      adressen: adressen.size, uhren: uhren.size, bildrufe: offen, bilder, stau, wasmBytes: speicher.reduce((s, w) => s + (w.deref()?.buffer.byteLength ?? 0), 0),
      physikwelten: welt.rigidbodyset ?? 0, ereignislisten: welt.eventqueue ?? 0, videos: document.querySelectorAll('video').length, elemente: document.getElementsByTagName('*').length,
    });
    stau = abgaben;
    if (!r) return z;
    const gross = (o) => o?.size ?? 0, { info } = r;
    let knoten = 0;
    r.__szene?.traverse?.(() => knoten++);
    (e.scene ?? e.stage?.scene)?.traverse(() => knoten++);
    return Object.assign(z, {
      objekte: knoten, geometrien: info.memory.geometries, threeTexturen: info.memory.textures, uniformpuffer: info.memory.uniformBuffers, betriebsmittel: gross(info.resources),
      threePipelines: gross(r._pipelines?.caches), programme: gross(r._pipelines?.programs.vertex) + gross(r._pipelines?.programs.fragment), zeichenobjekte: gross(r._objects?._renderObjects), shaderzustaende: gross(r._nodes?.nodeBuilderCache),
      ansichten: gross(e.views), modelle: gross(e.models), koerper: g.session.world?.bodies.length ?? 0, alteWelten: g.session.retired?.length ?? 0, protokoll: g.log.length,
    });
  };
})();
