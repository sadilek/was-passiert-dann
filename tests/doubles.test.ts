import { describe, expect, it } from 'vitest';
import { Doubles } from '../src/render/engine-doubles.ts';
import { Submitter } from '../src/render/engine-submit.ts';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

function karte() {
  let nr = 0;
  const pass: N[] = [], weg: string[] = [];
  const device: N = {
    createTexture: (d: N) => ({ name: d.label, destroy() {}, createView: (v?: N) => ({ nr: ++nr, von: d.label, mip: v?.baseMipLevel }) }),
    createBuffer: (d: N) => ({ nr: ++nr, label: d.label, size: d.size, usage: d.usage, destroy() { weg.push(d.label); } }),
    createBindGroup: (d: N) => ({ nr: ++nr, label: d.label, layout: d.layout, entries: [...d.entries].map((e) => ({ ...e })) }),
    createCommandEncoder: () => ({
      beginRenderPass: (d: N) => {
        const p: N = { ziel: d.colorAttachments[0].view, tiefe: d.depthStencilAttachment?.view, gruppen: [] };
        pass.push(p);
        return { setBindGroup: (_i: number, g: N) => p.gruppen.push(g), end() {} };
      },
      finish: () => ({}),
    }),
    queue: { submit() {}, writeBuffer() {}, writeTexture() {}, copyExternalImageToTexture() {}, onSubmittedWorkDone: () => Promise.resolve() },
  };
  return { device, pass, weg };
}
const sicht = (g: N, i = 0): N => g.entries[i].resource;

describe('Sichten auf Texturen', () => {
  it('werden nach einer Weile erneuert, samt der Bindegruppe, und zeigen dasselbe', () => {
    const { device } = karte(), fresh = new Doubles(device);
    const puffer = { buffer: device.createBuffer({ label: 'B' }) }, wie = { baseMipLevel: 2 };
    const v = device.createTexture({ label: 'T' }).createView(wie), eintraege = [{ binding: 0, resource: puffer }, { binding: 1, resource: v }];
    const g = device.createBindGroup({ label: 'G', layout: 'L', entries: eintraege });
    wie.baseMipLevel = 0; // three uses its descriptors again
    eintraege.length = 0;
    const gruppen = new Set<N>();
    for (let i = 0; i < 6000; i++) {
      fresh.begin();
      gruppen.add(fresh.group(g));
    }
    expect(gruppen.size).toBeGreaterThan(3);
    expect(gruppen.size).toBeLessThan(8);
    expect(new Set([...gruppen].map((x) => sicht(x, 1))).size).toBe(gruppen.size);
    for (const x of gruppen) expect([x.label, x.layout, sicht(x, 0), sicht(x, 1).von, sicht(x, 1).mip]).toEqual(['G', 'L', puffer, 'T', 2]);
  });

  it('zählen in einem Befehlspuffer nur einmal, und die Gruppen folgen einer neuen Sicht nach und nach', () => {
    const { device } = karte(), fresh = new Doubles(device), v = device.createTexture({ label: 'T' }).createView();
    const g = Array.from({ length: 50 }, (_, i) => device.createBindGroup({ label: `G${i}`, layout: 'L', entries: [{ binding: 0, resource: v }] }));
    let erste = 0, vorher: N[] = g, meiste = 0, geteilt = 0, laengste = 0;
    for (let i = 0; i < 3000; i++) {
      fresh.begin();
      const jetzt = g.map((x) => fresh.group(x) as N), da = new Set(jetzt.map((x) => sicht(x)));
      expect(da.size).toBeLessThan(3);
      geteilt = da.size > 1 ? geteilt + 1 : 0;
      laengste = Math.max(laengste, geteilt);
      meiste = Math.max(meiste, jetzt.filter((x, k) => x !== vorher[k]).length);
      vorher = jetzt;
      if (!da.has(v)) erste ||= i;
    }
    expect(erste).toBeGreaterThanOrEqual(256);
    expect(fresh.renewed).toBeGreaterThan(1);
    // 200 new groups in one frame took the graphics process of WebKit as long as a whole picture.
    expect(meiste).toBe(12);
    expect(laengste).toBe(4);
  });

  it('kommen nicht alle im selben Bild an die Reihe', () => {
    const { device } = karte(), fresh = new Doubles(device);
    const g = Array.from({ length: 200 }, (_, i) => device.createBindGroup({ layout: 'L', entries: [{ binding: 0, resource: device.createTexture({ label: `T${i}` }).createView() }] }));
    let meiste = 0;
    for (let i = 0; i < 6000; i++) {
      fresh.begin();
      const vorher = fresh.renewed;
      for (const x of g) fresh.group(x);
      meiste = Math.max(meiste, fresh.renewed - vorher);
    }
    expect(fresh.renewed).toBeGreaterThan(600);
    expect(meiste).toBeLessThan(6);
  });

  it('lässt in Ruhe, was es nicht kennt: Bild der Leinwand, Gruppen ohne Textur', () => {
    const { device } = karte(), fresh = new Doubles(device), leinwand: N = {};
    const g = device.createBindGroup({ layout: 'L', entries: [{ binding: 0, resource: { buffer: {} } }] });
    for (let i = 0; i < 3000; i++) {
      fresh.begin();
      expect(fresh.view(leinwand)).toBe(leinwand);
      expect(fresh.group(g)).toBe(g);
    }
  });

  it('erneuert auch, worauf gezeichnet wird, und zeichnet darauf und liest daraus dieselbe Textur', () => {
    const { device, pass } = karte(), submitter = new Submitter(device, { getCurrentTexture: () => ({ createView: () => ({}) }), canvas: {} } as N);
    const t = device.createTexture({ label: 'Schatten' }), v = t.createView(), tiefe = device.createTexture({ label: 'Tiefe' }).createView();
    const g = device.createBindGroup({ layout: 'L', entries: [{ binding: 0, resource: v }] });
    for (let i = 0; i < 1200; i++) {
      submitter.frame(() => {
        for (const ziel of [v, {}]) {
          const e = device.createCommandEncoder(), p = e.beginRenderPass({ colorAttachments: [{ view: ziel }], depthStencilAttachment: { view: tiefe } });
          p.setBindGroup(0, g);
          p.end();
          device.queue.submit([e.finish()]);
        }
      });
    }
    expect(submitter.doubles.renewed).toBe(2); // each of the two once
    for (let i = 0; i < pass.length; i += 2) {
      expect(pass[i].ziel.von).toBe('Schatten');
      expect(pass[i].tiefe).toBe(pass[i + 1].tiefe);
      expect(sicht(pass[i + 1].gruppen[0])).toBe(pass[i].ziel);
    }
    expect(new Set(pass.map((p) => p.ziel).filter((z) => z.von)).size).toBeGreaterThan(1);
  });
});

describe('Zwillinge von Puffern', () => {
  const UNIFORM = 0x48, VERTEX = 0x28;

  it('wechseln sich ab, ohne dass jedes Mal ein neuer Puffer oder eine neue Gruppe entsteht', () => {
    const { device, weg } = karte(), d = new Doubles(device);
    const b = device.createBuffer({ label: 'Kamera', size: 128, usage: UNIFORM }), anderer = device.createBuffer({ label: 'Licht', size: 64, usage: UNIFORM });
    const g = device.createBindGroup({ layout: 'L', entries: [{ binding: 0, resource: { buffer: b, offset: 0, size: 128 } }, { binding: 1, resource: { buffer: anderer } }] });
    const orte = new Set<N>(), gruppen = new Set<N>();
    for (let i = 0; i < 100; i++) {
      d.begin();
      const [ort, gruppe] = [d.place(b), d.group(g)] as N[];
      expect(sicht(gruppe).buffer).toBe(ort);
      expect(d.swap(b)).toBe(true);
      expect(d.place(b)).not.toBe(ort);
      const danach = d.group(g) as N;
      expect(sicht(danach)).toEqual({ buffer: d.place(b), offset: 0, size: 128 });
      expect(sicht(danach, 1).buffer).toBe(anderer);
      for (const x of [ort, d.place(b)]) orte.add(x);
      for (const x of [gruppe, danach]) gruppen.add(x);
    }
    expect([orte.size, gruppen.size]).toEqual([2, 2]);
    d.drop(b);
    expect(weg).toEqual(['Kamera']); // the twin; the buffer itself is not its business
  });

  it('gibt es so viele, wie ein Bild braucht, aber nicht für Puffer mit Ecken', () => {
    const { device } = karte(), d = new Doubles(device), b = device.createBuffer({ label: 'B', size: 16, usage: UNIFORM });
    for (let i = 0; i < 10; i++) {
      d.begin();
      const orte = new Set([d.place(b)]);
      for (let k = 0; k < 3; k++) {
        d.swap(b);
        orte.add(d.place(b));
      }
      expect(orte.size).toBe(4);
    }
    expect(d.swap(device.createBuffer({ label: 'Ecken', size: 16, usage: VERTEX }))).toBe(false);
  });

  it('vertragen sich mit neuen Sichten in derselben Gruppe', () => {
    const { device } = karte(), d = new Doubles(device), b = device.createBuffer({ label: 'B', size: 16, usage: UNIFORM }), v = device.createTexture({ label: 'T' }).createView();
    const g = device.createBindGroup({ layout: 'L', entries: [{ binding: 0, resource: { buffer: b } }, { binding: 1, resource: v }] });
    const sichten = new Set<N>();
    for (let i = 0; i < 5000; i++) {
      d.begin();
      const eins = d.group(g) as N;
      if (i % 2) d.swap(b);
      const zwei = d.group(g) as N;
      expect(sicht(zwei).buffer).toBe(d.place(b));
      expect(sicht(zwei, 1)).toBe(sicht(eins, 1));
      sichten.add(sicht(zwei, 1));
    }
    expect(sichten.size).toBe(d.renewed + 1);
    expect(d.renewed).toBeGreaterThan(2);
  });
});
