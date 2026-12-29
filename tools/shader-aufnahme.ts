/**
 * Plays every level on the tablet's quality level and records all pipelines (shaders and their settings) per room:
 * public/tablet/shader/<room>.json. On its first start the tablet builds them from there (src/render/engine-prepare.ts),
 * and the system keeps them. Run it again whenever a material, a light or a pass has changed: an old file does no harm,
 * but what is missing in it stutters.
 *
 * The rooms only hold what the first notebook needs, so that the first start does not grow. Each stage of the second one
 * has a file of its own, etappe-<NN>.json, with what its levels and its new parts need in any room and no room has.
 *
 *   npx tsx tools/shader-aufnahme.ts                       all rooms and all stages that have been delivered
 *   npx tsx tools/shader-aufnahme.ts --raum labor          one room        --etappe 3    one stage
 *   WPD_ENTWURF=1 npx tsx tools/shader-aufnahme.ts --etappe 3    before it is delivered
 *   npx tsx tools/shader-aufnahme.ts --pruefen             writes nothing; fails if a file is out of date
 *   --level 7,frei      only these levels ("frei" = Freies Bauen); only with --pruefen
 *   --am-stueck [n]     writes nothing; plays all levels in one page in a shuffled order (n = which) and compares: what a
 *                       shader looks like must not depend on what has been built before it
 *   --schnell           does not play the levels; finds everything that is compiled up front, and that should be all
 *
 * Always reports what was compiled only after the start of a run. That has to be nothing. The same goes for effects that can
 * be seen while the player builds, because to have their shaders compiled all of them are made visible for a moment: it
 * looks after a level has opened and, unless --schnell, after a reset and after the change to another level.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { chromium } from 'playwright-core';
import type { Browser, Page } from 'playwright-core';
import { createServer } from 'vite';
import type { Recording } from '../src/render/engine-rehearsal.ts';
import type { WorldId } from '../src/sim/types.ts';
import { etappe, etappeMit, reihenfolge } from '../src/app/zimmer.ts';
import { LEVELS } from '../src/levels/index.ts';

const a = process.argv.slice(2);
const opt = (k: string): string | undefined => (a.includes(`--${k}`) ? a[a.indexOf(`--${k}`) + 1] : undefined);
const check = a.includes('--pruefen') || a.includes('--am-stueck');
const quick = a.includes('--schnell');
const only = opt('level')?.split(',');
const FOLDER = 'public/tablet/shader';
/** A level, or free building in a room with the parts that a stage has brought along (0 = those of the first notebook, null = all). */
type What = number | { room: WorldId; stage: number | null };

interface Pipe {
  label: string;
  /** 'auto': the small programs that three makes mipmaps with. */
  groups: GPUBindGroupLayoutEntry[][] | 'auto';
  vertex: { code: string; entryPoint: string; buffers: (GPUVertexBufferLayout | null)[] };
  fragment?: { code: string; entryPoint: string; targets: (GPUColorTargetState | null)[] };
  primitive: GPUPrimitiveState;
  depthStencil?: GPUDepthStencilState;
  multisample?: GPUMultisampleState;
}

/** Runs in the page before everything else: notes what each pipeline is made of. */
function spy(): void {
  const made: Pipe[] = [];
  (window as unknown as { __pipes: Pipe[] }).__pipes = made;
  const code = new WeakMap<object, string>();
  const entries = new WeakMap<object, GPUBindGroupLayoutEntry[]>();
  const groups = new WeakMap<object, GPUBindGroupLayoutEntry[][]>();
  const plain = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
  const p = GPUDevice.prototype as unknown as Record<string, (d: never) => object>;
  const after = <D>(name: string, note: (made: object, d: D) => void): void => {
    const real = p[name]! as unknown as (d: D) => object;
    p[name] = function (this: unknown, d: D) {
      const r = real.call(this, d);
      note(r, d);
      return r;
    } as never;
  };
  after<GPUShaderModuleDescriptor>('createShaderModule', (r, d) => code.set(r, d.code));
  after<GPUBindGroupLayoutDescriptor>('createBindGroupLayout', (r, d) => entries.set(r, plain([...d.entries])));
  after<GPUPipelineLayoutDescriptor>('createPipelineLayout', (r, d) => groups.set(r, [...d.bindGroupLayouts].map((l) => entries.get(l!)!)));
  const note = (_: object, d: GPURenderPipelineDescriptor): void => {
    made.push(plain({
      label: d.label ?? '', groups: typeof d.layout === 'string' ? 'auto' : groups.get(d.layout)!,
      vertex: { code: code.get(d.vertex.module)!, entryPoint: d.vertex.entryPoint!, buffers: [...(d.vertex.buffers ?? [])] },
      ...(d.fragment ? { fragment: { code: code.get(d.fragment.module)!, entryPoint: d.fragment.entryPoint!, targets: [...d.fragment.targets] } } : {}),
      primitive: d.primitive ?? {}, ...(d.depthStencil ? { depthStencil: d.depthStencil } : {}), ...(d.multisample ? { multisample: d.multisample } : {}),
    }) as Pipe);
  };
  after('createRenderPipeline', note);
  after('createRenderPipelineAsync', note);
}

/**
 * Also runs in the page. Plays faster than real time, with a frame for every step so that all effects show up.
 * @param then level to change to at the end
 */
async function play(what: What, run: boolean, then: number): Promise<{ pipes: Pipe[]; late: string[]; phase: string; stuck: string[]; parts: string[] }> {
  const w = window as unknown as { __game: import('../src/game/devapi.ts').DevApi; __pipes: Pipe[]; __parts: string[] };
  const { session, engine } = w.__game;
  const g = w.__game;
  if (typeof what === 'number') {
    await g.level(what);
    await g.solve();
  } else {
    const { allParts } = await (new Function('return import("/src/sim/index.ts")')() as Promise<typeof import('../src/sim/index.ts')>);
    const { undelivered } = await (new Function('return import("/src/levels/index.ts")')() as Promise<typeof import('../src/levels/index.ts')>);
    const inventory = allParts().filter((p) => (what.stage === null ? !undelivered(p) : (p.etappe ?? 0) === what.stage)).map((p) => ({ part: p.id, count: Infinity }));
    await g.custom({ world: what.room, inventory, parParts: 0 });
  }
  await engine.ready();
  const parts = new Set<string>();
  const seen = (): void => { for (const p of [...session.level.fixed, ...session.placements]) parts.add(p.part); };
  seen();
  const before = w.__pipes.length;
  const frame = (): Promise<void> => new Promise((r) => { requestAnimationFrame(() => r()); });
  const stuck: string[] = [];
  const look = async (when: string): Promise<void> => {
    for (let n = 0; n < 5; n++) await frame();
    // A candle that is lit from the beginning may burn.
    const lit = [...session.level.fixed, ...session.placements].some((p) => p.part === 'kerze' && p.params?.['an'] !== false);
    const visit = (o: import('three/webgpu').Object3D): void => {
      if (!o.visible) return;
      if (lit && o.name === 'Flammen') return;
      if ('geometry' in o && (o as import('three/webgpu').Mesh).count !== 0) stuck.push(`${o.name || o.type} ${when}`);
      o.children.forEach(visit);
    };
    const root = (engine as unknown as { scene: import('three/webgpu').Scene }).scene.getObjectByName('Effekte');
    if (root) visit(root);
  };
  await look('nach dem Öffnen');
  if (run && typeof what === 'number') {
    g.start();
    for (let n = 0, after = 0; n < 60 * 90 && after < 90; n++) {
      g.advance(0.04);
      if (session.phase !== 'run') after++;
      await frame();
    }
  } else if (run) {
    // Every part once on the table, as many at a time as there is room for, and then let it happen.
    let left = session.level.inventory.map((i) => i.part);
    while (left.length) {
      const rest: string[] = [];
      for (const part of left) {
        let ok = false;
        for (let z = -0.55; !ok && z < 0.6; z += 0.1) for (let x = -1.15; !ok && x < 1.2; x += 0.1) for (const y of [0, 0.1, 0.2]) ok ||= session.add({ part, x, y, z, yaw: 0 }) !== null;
        if (!ok) rest.push(part);
      }
      await engine.sync(session);
      for (let n = 0; n < 20; n++) await frame();
      seen();
      g.start();
      for (let n = 0; n < 150; n++) {
        g.advance(0.04);
        await frame();
      }
      session.reset();
      session.clear();
      await engine.sync(session);
      if (rest.length === left.length) {
        console.warn(`[render] kein Platz für ${rest.join(', ')}`);
        break;
      }
      left = rest;
    }
  }
  await engine.ready();
  const { phase } = session;
  const pipes = w.__pipes.slice();
  if (run && typeof what === 'number') {
    session.reset();
    for (let n = 0; n < 200; n++) await frame(); // the last smoke
    await look('nach dem Zurücksetzen');
    await g.level(then);
    await engine.ready();
    await look('nach dem Levelwechsel');
  }
  return { pipes, late: pipes.slice(before).map((p) => p.label), phase, stuck, parts: [...parts] };
}

/** Runs in the page: only opens a level, without a page of its own. */
async function open(what: What): Promise<Pipe[]> {
  const w = window as unknown as { __game: import('../src/game/devapi.ts').DevApi; __pipes: Pipe[] };
  const before = w.__pipes.length;
  if (typeof what === 'number') {
    await w.__game.level(what);
    await w.__game.solve();
  } else {
    const { allParts } = await (new Function('return import("/src/sim/index.ts")')() as Promise<typeof import('../src/sim/index.ts')>);
    const { undelivered } = await (new Function('return import("/src/levels/index.ts")')() as Promise<typeof import('../src/levels/index.ts')>);
    await w.__game.custom({ world: what.room, inventory: allParts().filter((p) => (what.stage === null ? !undelivered(p) : (p.etappe ?? 0) === what.stage)).map((p) => ({ part: p.id, count: Infinity })), parParts: 0 });
  }
  await w.__game.engine.ready();
  return w.__pipes.slice(before);
}

/** Everything twice becomes once. */
function pack(pipes: Pipe[]): Recording {
  const out: Recording = { modules: [], layouts: [], pipelines: [] };
  const index = <T>(list: T[]): ((x: T) => number) => {
    const known = new Map<string, number>();
    return (x) => {
      const key = JSON.stringify(x);
      if (!known.has(key)) known.set(key, list.push(x) - 1);
      return known.get(key)!;
    };
  };
  const module = index(out.modules);
  const layout = index(out.layouts);
  const seen = new Set<string>();
  // Sorted, so that the same game always gives the same file; the name of the first one stays, so names are sorted too.
  const text = (p: Pipe): string => JSON.stringify({ ...p, label: '' }), name = (p: Pipe): string => p.label.replace(/^renderPipeline_|_\d+$/g, '');
  const order = new Map(pipes.map((p) => [p, `${text(p)} ${name(p)}`]));
  for (const p of [...pipes].sort((x, y) => (order.get(x)! < order.get(y)! ? -1 : 1))) {
    if (seen.has(text(p))) continue;
    seen.add(text(p));
    const { code, ...vertex } = p.vertex;
    out.pipelines.push({
      name: name(p), groups: p.groups === 'auto' ? 'auto' : p.groups.map(layout), vertex: { ...vertex, module: module(code) },
      ...(p.fragment ? { fragment: { entryPoint: p.fragment.entryPoint, targets: p.fragment.targets, module: module(p.fragment.code) } } : {}),
      primitive: p.primitive, ...(p.depthStencil ? { depthStencil: p.depthStencil } : {}), ...(p.multisample ? { multisample: p.multisample } : {}),
    });
  }
  return out;
}

/** What makes a pipeline, whatever it is called. */
function keys(r: Recording): Map<string, string> {
  return new Map(r.pipelines.map((p) => [JSON.stringify({
    ...p, name: '', groups: p.groups === 'auto' ? 'auto' : p.groups.map((g) => r.layouts[g]), vertex: { ...p.vertex, module: r.modules[p.vertex.module] },
    fragment: p.fragment && { ...p.fragment, module: r.modules[p.fragment.module] },
  }), p.name]));
}

/** Only what is not known yet. */
function without(r: Recording, known: Map<string, string>): Recording {
  const fresh = [...keys(r).keys()].flatMap((k, i) => (known.has(k) ? [] : [r.pipelines[i]!]));
  const out: Recording = { modules: [], layouts: [], pipelines: [] };
  const take = <T>(from: T[], to: T[]) => {
    const at = new Map<number, number>();
    return (i: number): number => {
      if (!at.has(i)) at.set(i, to.push(from[i]!) - 1);
      return at.get(i)!;
    };
  };
  const module = take(r.modules, out.modules), layout = take(r.layouts, out.layouts);
  for (const p of fresh) {
    out.pipelines.push({
      ...p, groups: p.groups === 'auto' ? 'auto' : p.groups.map(layout), vertex: { ...p.vertex, module: module(p.vertex.module) },
      ...(p.fragment ? { fragment: { ...p.fragment, module: module(p.fragment.module) } } : {}),
    });
  }
  return out;
}
/** Does the file say the same already? Every tablet fetches a changed one again: 8 MB for all rooms, 0.6 compressed. */
function same(file: string, name: string, text: string): boolean {
  if (!existsSync(file)) return false;
  const what = (r: Recording) => JSON.stringify([[...keys(r).keys()].sort(), r.teile]);
  return what(read(name)) === what(JSON.parse(text) as Recording);
}
const read = (name: string): Recording => JSON.parse(readFileSync(`${FOLDER}/${name}.json`, 'utf8')) as Recording;

const server = await createServer({ logLevel: 'error', server: { port: 0, hmr: false, watch: null } });
await server.listen();
const url = new URL(`?dev&geraet=tablet${process.env['WPD_ENTWURF'] ? '&entwurf' : ''}`, server.resolvedUrls!.local[0]!).href;
const browser: Browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist'] });
let bad = 0;
let ghosts = 0;

async function start(): Promise<Page> {
  const page = await browser.newPage({ viewport: { width: 1366, height: 1024 }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => console.log(`[pageerror] ${e.message}`));
  page.on('console', (m) => m.text().includes('[render]') && m.type() === 'warning' && console.log(`[warning] ${m.text().slice(0, 300)}`));
  await page.addInitScript('globalThis.__name = (f) => f;'); // tsx puts this helper into every function
  await page.addInitScript(spy);
  await page.goto(url);
  await page.waitForFunction('window.__game?.ready', undefined, { timeout: 120_000 });
  return page;
}

const rooms = [...new Set(LEVELS.map((l) => l.world))];
const stages = [...new Set(LEVELS.map((l) => etappeMit(l.n)).filter((i) => i > 0))].sort((x, y) => x - y);
const title = (what: What): string => (typeof what === 'number' ? `Level ${what}` : `Freies Bauen${what.stage ? ` in ${what.room}` : ''}`);

/** All levels one after the other. The tablet has prepared all rooms by then, so any of the files may know a pipeline. */
async function inOneGo(turn: number): Promise<void> {
  const known = new Set<string>();
  for (const name of reihenfolge(1, LEVELS)) for (const k of keys(read(name)).keys()) known.add(k);
  const list: What[] = [...LEVELS.map((l) => l.n), ...rooms.map((room) => ({ room, stage: null }))];
  let seed = turn * 7919 + 1;
  for (let i = list.length - 1; i > 0; i--) {
    seed = (seed * 48271) % 2147483647;
    const k = seed % (i + 1);
    [list[i], list[k]] = [list[k]!, list[i]!];
  }
  const page = await start();
  for (const what of list) {
    const made = pack(await page.evaluate(`(${open})(${JSON.stringify(what)})`));
    const missing = [...keys(made)].filter(([k]) => !known.has(k)).map(([, name]) => name);
    console.log(`  ${title(what)}: ${made.pipelines.length} neue Pipelines, davon in keiner Datei: ${missing.length}${missing.length ? ` (${missing.join(', ')})` : ''}`);
    bad += missing.length;
  }
  await page.close();
}

/** A page of its own for every level: nothing may be there only because of the one before. */
async function record(what: What): Promise<{ pipes: Pipe[]; parts: string[] }> {
  for (let attempt = 1; ; attempt++) {
    let page: Page | undefined;
    try {
      page = await start();
      // Its neighbour; in a stage that is not complete yet some numbers are missing.
      const i = LEVELS.findIndex((l) => l.n === what), then = (LEVELS[i - 1] ?? LEVELS[i + 1] ?? LEVELS[0]!).n;
      const { pipes, late, phase, stuck, parts } = await page.evaluate(`(${play})(${JSON.stringify(what)}, ${!quick}, ${then})`) as Awaited<ReturnType<typeof play>>;
      console.log(`  ${title(what)}: ${pipes.length} Pipelines${quick ? '' : `, im Lauf ${late.length}${late.length ? ` (${late.join(', ')})` : ''}${typeof what === 'number' ? `, Ende: ${phase}` : ''}`}`);
      if (stuck.length) console.log(`  FEHLER: Effekte beim Bauen zu sehen: ${stuck.join(', ')}`);
      bad += late.length;
      ghosts += stuck.length;
      return { pipes, parts };
    } catch (e) {
      if (attempt === 3) throw e;
      console.log(`  noch einmal: ${(e as Error).message.split('\n')[0]}`);
    } finally {
      await page?.close();
    }
  }
}

try {
  mkdirSync(FOLDER, { recursive: true });
  if (a.includes('--am-stueck')) await inOneGo(Number(opt('am-stueck')) || 1);
  else {
    // The rooms come first: a stage only holds what they do not have.
    const jobs: { name: string; stage: number; wanted: boolean; list: What[] }[] = [
      ...rooms.map((room) => ({ name: room, stage: 0, wanted: opt('raum') ? opt('raum') === room : !opt('etappe'), list: [...LEVELS.filter((l) => l.world === room && !etappeMit(l.n)).map((l) => l.n), { room, stage: 0 }] })),
      ...stages.map((stage) => ({ name: etappe(stage), stage, wanted: opt('etappe') ? Number(opt('etappe')) === stage : !opt('raum'), list: [...LEVELS.filter((l) => etappeMit(l.n) === stage).map((l) => l.n), ...rooms.map((room) => ({ room, stage }))] })),
    ];
    if (!jobs.some((j) => j.wanted)) throw new Error('Diesen Raum oder diese Etappe gibt es nicht (Entwürfe nur mit WPD_ENTWURF=1)');
    for (const { name, stage, wanted, list: whole } of jobs) {
      const list = whole.filter((x) => !only || only.includes(typeof x === 'number' ? String(x) : 'frei'));
      if (!wanted || !list.length) continue;
      console.log(name);
      const pipes: Pipe[] = [], parts = new Set<string>();
      for (let i = 0; i < list.length; i += 2) for (const r of await Promise.all(list.slice(i, i + 2).map(record))) {
        pipes.push(...r.pipes);
        for (const p of r.parts) parts.add(p);
      }
      const now = without(pack(pipes), new Map(stage ? [...rooms, ...stages.filter((i) => i < stage).map(etappe).filter((n) => existsSync(`${FOLDER}/${n}.json`))].flatMap((n) => [...keys(read(n))]) : []));
      const file = `${FOLDER}/${name}.json`;
      const text = JSON.stringify({ ...now, teile: [...parts].sort() } satisfies Recording);
      if (!check) {
        if (only || quick) console.log('  nichts geschrieben');
        else if (same(file, name, text)) console.log('  unverändert, die Datei bleibt');
        else writeFileSync(file, text);
        console.log(`  ${now.pipelines.length} Pipelines, ${parts.size} Teile, ${(text.length / 1e6).toFixed(2)} MB, gepackt ${Math.round(gzipSync(text).length / 1e3)} kB → ${file}`);
        continue;
      }
      let old = new Map<string, string>();
      try {
        old = keys(read(name));
      } catch {
        console.log(`  ${file} fehlt`);
      }
      const missing = [...keys(now)].filter(([k]) => !old.has(k)).map(([, name]) => name);
      console.log(`  ${now.pipelines.length} Pipelines, davon nicht in der Datei: ${missing.length}${missing.length ? ` (${missing.slice(0, 12).join(', ')})` : ''}`);
      bad += missing.length;
    }
  }
} finally {
  await browser.close();
  await server.close();
}
if (bad) console.log(`${check ? 'FEHLER' : 'Achtung'}: ${bad} Pipelines ${check ? 'fehlen oder ' : ''}entstehen erst im Lauf`);
process.exit((check && bad) || ghosts ? 1 : 0);
