import { describe, expect, it, vi } from 'vitest';
import { Submitter } from '../src/render/engine-submit.ts';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/** A graphics card that remembers in which order it is told things. */
function karte(geduldig = true) {
  const log: string[] = [], warten: (() => void)[] = [];
  const encoder = (label = ''): N => {
    const zeilen: string[] = [];
    return {
      beginRenderPass: (d: N) => {
        const teile: string[] = [];
        return {
          setPipeline: (p: string) => teile.push(p), setBindGroup: (_i: number, g: N) => teile.push(g.name), draw: (n: number) => teile.push(`draw ${n}`),
          end: () => zeilen.push(`${d.label}${d.timestampWrites ? `@${d.timestampWrites.beginningOfPassWriteIndex}` : ''}${typeof d.colorAttachments[0]?.view === 'string' ? ` auf ${d.colorAttachments[0].view} ` : ''}[${d.colorAttachments[0]?.clearValue?.r ?? '-'}](${teile.join(' ')})`),
        };
      },
      copyTextureToTexture: () => zeilen.push('kopie'),
      finish: () => ({ label, zeilen }),
    };
  };
  const device: N = {
    createCommandEncoder: (d?: N) => encoder(d?.label),
    createBindGroup: (d: N) => ({ name: `${d.label}${[...d.entries].map((e) => (e.resource.buffer.name.endsWith("'") ? "'" : '')).join('')}`, entries: d.entries }),
    createTexture: (d: N) => ({ name: d.label, createView: () => ({}), destroy: () => log.push(`weg ${d.label}`) }),
    createBuffer: (d: N) => ({ name: d.label, label: `${d.label}'`, size: d.size, usage: d.usage, destroy: () => log.push(`weg ${d.label}`) }),
    queue: {
      submit: (l: N[]) => { for (const c of l) log.push(`ab ${c.zeilen.join(' ')}`); },
      writeBuffer: (b: N, at: number, data: ArrayBufferView & { length: number }, from = 0, size?: number) => log.push(`schreibt ${b.name}@${at}: ${[...data as N].slice(from, size === undefined ? undefined : from + size)}`),
      writeTexture: (d: N) => log.push(`textur ${d}`), copyExternalImageToTexture() {},
      onSubmittedWorkDone: () => new Promise<void>((r) => warten.push(r)),
    },
  };
  const leinwand = { width: 100, height: 50 };
  let bild = 0;
  const screen: N = { canvas: leinwand, getCurrentTexture: () => ({ ...leinwand, createView: () => `Leinwand ${++bild}` }) };
  const submitter = new Submitter(device, screen, geduldig);
  /** What three does for one pass. `innen` happens after it has begun and before anything is drawn. */
  const zeichne = (name: string, gruppe?: N, innen?: () => void, clear?: N, view: N = {}): void => {
    const e = device.createCommandEncoder({ label: name });
    const p = e.beginRenderPass({ label: name, colorAttachments: [{ view, clearValue: clear }] });
    innen?.();
    p.setPipeline('p');
    if (gruppe) p.setBindGroup(0, gruppe);
    p.draw(3);
    p.end();
    device.queue.submit([e.finish()]);
  };
  const gruppe = (name: string, buffer: N): N => device.createBindGroup({ label: name, entries: [{ binding: 0, resource: { buffer } }] });
  const fertig = async (): Promise<void> => {
    for (const r of warten.splice(0)) r();
    await new Promise((r) => setTimeout(r));
  };
  /** Into the picture on the screen, as three does it. */
  const zeichneAuf = (name: string): void => zeichne(name, undefined, undefined, undefined, screen.getCurrentTexture().createView());
  return { device, submitter, log, zeichne, zeichneAuf, gruppe, fertig, leinwand };
}

describe('Ein Befehlspuffer je Bild', () => {
  it('fasst die Durchgänge zusammen, der innere kommt vor dem äußeren', () => {
    const { submitter, log, zeichne } = karte();
    submitter.frame(() => {
      zeichne('schatten');
      zeichne('endbild', undefined, () => zeichne('szene'));
    });
    expect(log).toEqual(['ab schatten[-](p draw 3) szene[-](p draw 3) endbild[-](p draw 3)']);
    expect(submitter.most).toBe(1);
  });

  it('lässt frühere Durchgänge die alten Werte sehen', async () => {
    const { device, submitter, log, zeichne, gruppe, fertig } = karte();
    const b = device.createBuffer({ label: 'B' }), c = device.createBuffer({ label: 'C' }), g = gruppe('gB', b);
    const werte = new Float32Array([1, 2, 3, 4]);
    submitter.frame(() => {
      device.queue.writeBuffer(b, 0, werte);
      zeichne('eins', g);
      werte[1] = 7;
      device.queue.writeBuffer(c, 0, new Uint8Array([9])); // nobody has read it yet
      device.queue.writeBuffer(b, 4, werte, 1, 2);
      werte[1] = 99; // three uses its arrays again
      zeichne('zwei', g);
    });
    expect(log.length).toBe(3); // the rest waits for the first part
    await fertig();
    expect(log).toEqual([
      `schreibt B@0: ${[...new Uint8Array(new Float32Array([1, 2, 3, 4]).buffer)]}`, 'schreibt C@0: 9', 'ab eins[-](p gB draw 3)', `schreibt B@4: ${[...new Uint8Array(new Float32Array([7, 3]).buffer)]}`, 'ab zwei[-](p gB draw 3)',
    ]);
  });

  it('schreibt jedes Byte so, wie es war, auch aus der Mitte eines Feldes und wenn viel zusammenkommt', () => {
    const { device, submitter, log } = karte(), roh = new Uint8Array(400_000).map((_, i) => (i * 31 + (i >> 8)) & 255), soll: string[] = [];
    roh.set([255, 255, 255, 255, 1, 0, 160, 127], 16); // as fractions these are no numbers
    const alle = new Float32Array(roh.buffer), felder: [(ArrayBufferView | ArrayBuffer) & { BYTES_PER_ELEMENT?: number }, number, number?][] = [
      [new Float32Array(roh.buffer, 0, 16), 0], [new Float32Array(roh.buffer, 0, 64), 4, 2], [new Float32Array(roh.buffer, 16, 8), 1, 4], [new Uint16Array(roh.buffer, 2, 9), 1, 2],
      [new Uint8Array(roh.buffer, 5, 20), 3, 8], [roh.buffer, 1000, 3000], [alle, 0], ...Array.from({ length: 12 }, (_, i): [Float32Array, number, number] => [alle, i * 100, 25_000]),
    ];
    for (let mal = 0; mal < 2; mal++) {
      submitter.frame(() => {
        for (const [feld, von, wieviel] of felder) {
          const einheit = feld.BYTES_PER_ELEMENT ?? 1, anfang = ArrayBuffer.isView(feld) ? feld.byteOffset : 0, start = anfang + von * einheit;
          soll.push(`schreibt B@0: ${[...roh.slice(start, wieviel === undefined ? anfang + feld.byteLength : start + wieviel * einheit)]}`);
          device.queue.writeBuffer(device.createBuffer({ label: 'B' }), 0, feld, von, wieviel);
        }
        roh.reverse(); // three uses its arrays again
      });
      device.queue.writeTexture('T');
    }
    const da = log.filter((z) => z.startsWith('schreibt'));
    expect(da.length).toBe(felder.length * 2);
    expect(da.findIndex((z, i) => z !== soll[i])).toBe(-1);
  });

  it('merkt sich die Hintergrundfarbe, auch wenn das Objekt danach etwas anderes sagt', () => {
    const { submitter, log, zeichne } = karte();
    const farbe = { r: 1, g: 0, b: 0, a: 1 };
    submitter.frame(() => zeichne('a', undefined, () => { farbe.r = 0; }, farbe));
    expect(log).toEqual(['ab a[1](p draw 3)']);
  });

  it('schickt Kopien an der richtigen Stelle und wirft erst danach weg', async () => {
    const { device, submitter, log, zeichne, fertig } = karte();
    const t = device.createTexture({ label: 'T' });
    submitter.frame(() => {
      zeichne('a');
      t.destroy();
      const e = device.createCommandEncoder({ label: 'k' });
      e.copyTextureToTexture();
      device.queue.submit([e.finish()]);
      zeichne('b');
    });
    await fertig();
    expect(log).toEqual(['ab a[-](p draw 3)', 'ab kopie', 'ab b[-](p draw 3)', 'weg T']);
  });

  it('lässt außerhalb eines Bildes alles, wie es ist', () => {
    const { submitter, log, zeichne } = karte();
    zeichne('a');
    zeichne('b');
    expect(log).toEqual(['ab a[-](p draw 3)', 'ab b[-](p draw 3)']);
    expect(submitter.most).toBe(2);
  });

  it('zeichnet das nächste Bild schon, schickt es aber erst, wenn die Karte fertig ist, und schreibt auch erst dann', async () => {
    const { device, submitter, log, zeichne, gruppe, fertig } = karte(), b = device.createBuffer({ label: 'B' }), g = gruppe('gB', b);
    const bild = (n: number): void => submitter.frame(() => {
      device.queue.writeBuffer(b, 0, new Uint8Array([n]));
      zeichne(`bild${n}`, g);
    });
    bild(1);
    expect(submitter.behind).toBe(false);
    log.length = 0;
    bild(2);
    expect([log, submitter.behind]).toEqual([[], true]);
    await fertig();
    expect(log).toEqual(['schreibt B@0: 2', 'ab bild2[-](p gB draw 3)']);
    expect([submitter.behind, submitter.open, submitter.most, submitter.early]).toEqual([false, 1, 1, 0]);
    await fertig();
    expect(submitter.open).toBe(0);
  });

  it('schreibt beim zweiten Mal in einen Zwilling statt das Bild zu zerreißen', () => {
    const { device, submitter, log, zeichne, gruppe } = karte(), b = device.createBuffer({ label: 'B', size: 2, usage: 0x48 }), g = gruppe('gB', b);
    submitter.frame(() => {
      device.queue.writeBuffer(b, 0, new Uint8Array([1, 1]));
      zeichne('eins', g);
      device.queue.writeBuffer(b, 0, new Uint8Array([2, 2]));
      zeichne('zwei', g);
    });
    expect(log).toEqual(['schreibt B@0: 1,1', "schreibt B'@0: 2,2", "ab eins[-](p gB draw 3) zwei[-](p gB' draw 3)"]);
    log.length = 0;
    device.queue.writeBuffer(b, 1, new Uint8Array([3])); // outside a frame, and where the content is now
    expect(log).toEqual(["schreibt B'@1: 3"]);
  });

  it('holt sich das Bild auf dem Schirm erst, wenn es wirklich gezeichnet wird, und lässt es weg, wenn das Fenster inzwischen anders ist', async () => {
    const { submitter, log, zeichne, zeichneAuf, fertig, leinwand } = karte();
    submitter.frame(() => zeichneAuf('a'));
    submitter.frame(() => zeichneAuf('b'));
    expect(log).toEqual(['ab a auf Leinwand 1 [-](p draw 3)']);
    await fertig();
    expect(log[1]).toBe('ab b auf Leinwand 2 [-](p draw 3)');
    submitter.frame(() => {
      zeichne('schatten');
      zeichneAuf('c');
    });
    leinwand.width = 200;
    await fertig();
    expect(log[2]).toBe('ab schatten[-](p draw 3)');
  });

  it('merkt sich, wohin die Zeiten eines Durchgangs gehören, auch wenn das nächste Bild dasselbe Objekt benutzt', async () => {
    const { device, submitter, log, fertig } = karte(), zeiten = { querySet: {}, beginningOfPassWriteIndex: 0 };
    for (let i = 0; i < 3; i++) {
      submitter.frame(() => {
        zeiten.beginningOfPassWriteIndex = i * 2;
        const e = device.createCommandEncoder({});
        e.beginRenderPass({ label: 'p', colorAttachments: [], timestampWrites: zeiten }).end();
        device.queue.submit([e.finish()]);
      });
      if (i) await fertig();
    }
    expect(log).toEqual(['ab p@0[-]()', 'ab p@2[-]()', 'ab p@4[-]()']);
  });

  it('zählt Bilder und nicht, was die Lader nebenher schicken', () => {
    const { submitter, zeichne } = karte();
    for (let i = 0; i < 5; i++) zeichne('lader');
    expect([submitter.open, submitter.behind]).toEqual([5, false]);
  });

  it('gibt Wartenden erst Bescheid, wenn auch das zurückgehaltene Bild fertig ist, und wirft bis dahin nichts weg', async () => {
    const { device, submitter, log, zeichne, fertig } = karte(), t = device.createTexture({ label: 'T' });
    let gehoert = false;
    submitter.frame(() => zeichne('a'));
    submitter.frame(() => zeichne('b'));
    void device.queue.onSubmittedWorkDone().then(() => { gehoert = true; });
    t.destroy();
    await fertig();
    expect([gehoert, log]).toEqual([false, ['ab a[-](p draw 3)', 'ab b[-](p draw 3)', 'weg T']]);
    await fertig();
    expect(gehoert).toBe(true);
  });

  it('lässt nichts am zurückgehaltenen Bild vorbei', () => {
    const { device, submitter, log, zeichne } = karte();
    for (const tu of [() => zeichne('lader'), () => device.queue.writeTexture('T'), () => device.queue.writeBuffer({ name: 'X' }, 0, new Uint8Array([5]))]) {
      submitter.frame(() => zeichne('a'));
      submitter.frame(() => zeichne('b'));
      log.length = 0;
      tu();
      expect(log[0]).toBe('ab b[-](p draw 3)');
      expect(log.length).toBe(2);
    }
  });

  it('hebt auf, was zwischen zwei Bildern anfällt, bis die Karte ruht', async () => {
    const { device, submitter, log, zeichne, gruppe, fertig } = karte(), b = device.createBuffer({ label: 'B' }), t = device.createTexture({ label: 'T' });
    const vorarbeit = (): number => submitter.beside(() => {
      device.queue.writeBuffer(b, 0, new Uint8Array([7]));
      zeichne('vorarbeit', gruppe('gB', b));
      t.destroy();
      return 5;
    });
    submitter.frame(() => zeichne('a'));
    log.length = 0;
    expect([vorarbeit(), log, submitter.behind]).toEqual([5, [], false]);
    let gehoert = false;
    void device.queue.onSubmittedWorkDone().then(() => { gehoert = true; });
    await fertig();
    expect(log).toEqual(['schreibt B@0: 7', 'ab vorarbeit[-](p gB draw 3)', 'weg T']);
    expect([gehoert, submitter.early]).toEqual([false, 0]);
    await fertig();
    expect(gehoert).toBe(true);
    // Nothing to wait for: at once.
    log.length = 0;
    vorarbeit();
    expect(log[0]).toBe('schreibt B@0: 7');
  });

  it('schickt Vorarbeit mit dem nächsten Bild, in der richtigen Reihenfolge', async () => {
    const { submitter, log, zeichne, fertig } = karte();
    submitter.frame(() => zeichne('a'));
    log.length = 0;
    submitter.beside(() => zeichne('vorarbeit'));
    submitter.frame(() => zeichne('b'));
    submitter.beside(() => zeichne('mehr'));
    expect([log, submitter.behind]).toEqual([[], true]);
    await fertig();
    expect(log).toEqual(['ab vorarbeit[-](p draw 3) b[-](p draw 3) mehr[-](p draw 3)']);
    expect([submitter.early, submitter.behind]).toEqual([0, false]);
  });

  it('gibt einer langsamen Karte die Schuld erst, wenn die Seite Zeit hatte, von ihr zu hören', () => {
    const { submitter, zeichne } = karte(false);
    let jetzt = 100;
    const uhr = vi.spyOn(performance, 'now').mockImplementation(() => jetzt);
    submitter.frame(() => zeichne('a'));
    submitter.frame(() => zeichne('b'));
    jetzt = 104;
    expect([submitter.behind, submitter.late()]).toEqual([true, false]);
    jetzt = 109;
    expect(submitter.late()).toBe(true);
    uhr.mockRestore();
  });

  /** Frames are left out because another one waits, and the card takes `ms` for the one it is working on. */
  const spaet = () => {
    const k = karte(), { submitter, zeichne, fertig } = k;
    let jetzt = 100;
    vi.spyOn(performance, 'now').mockImplementation(() => jetzt);
    const bild = (): void => submitter.frame(() => zeichne('a'));
    return { ...k, bild, vergeht: (ms: number) => { jetzt += ms; }, liegen: async (ms: number, mal: number): Promise<boolean[]> => {
      const gesagt: boolean[] = [];
      for (let i = 0; i < mal; i++) {
        await fertig();
        await fertig();
        bild();
        bild();
        expect(submitter.behind).toBe(true);
        gesagt.push(submitter.late());
        jetzt += ms;
        await fertig();
      }
      await fertig();
      return gesagt;
    } };
  };

  it('hört mit dem Warten auf, wenn die Karte fast die ganze Zeit braucht, und fängt nach 600 Bildern wieder an', async () => {
    const { submitter, bild, fertig, liegen } = spaet();
    expect(await liegen(18, 3)).toEqual([false, false, false]);
    expect(submitter.early).toBe(0);
    for (let i = 0; i < 700; i++) {
      if (submitter.behind) await fertig();
      bild();
      if (i % 2) await fertig();
    }
    expect(submitter.early).toBeGreaterThan(250);
    expect(submitter.early).toBeLessThan(310);
    vi.restoreAllMocks();
  });

  it('wartet weiter, wenn die Karte überlastet ist, und sagt es nach dem dritten Mal', async () => {
    const { submitter, liegen } = spaet();
    expect(await liegen(25, 6)).toEqual([false, false, false, true, true, true]);
    expect(submitter.early).toBe(0);
    vi.restoreAllMocks();
  });

  it('gibt nichts auf Bilder, die nur wegen eines Rucklers davor liegen geblieben sind', async () => {
    const { submitter, bild, liegen } = spaet();
    expect(await liegen(12, 8)).toEqual(Array(8).fill(false));
    bild();
    bild();
    expect([submitter.open, submitter.early]).toEqual([1, 0]);
    vi.restoreAllMocks();
  });

  it('wartet wieder, wenn auch ohne Warten Bilder ausfallen, und versucht es dann lange nicht mehr', async () => {
    const { submitter, bild, fertig, liegen, vergeht } = spaet();
    await liegen(18, 3);
    bild();
    bild();
    expect([submitter.open, submitter.early]).toEqual([2, 1]);
    vergeht(20);
    expect(submitter.late()).toBe(true);
    await fertig();
    expect(await liegen(18, 5)).toEqual([false, false, false, true, true]);
    expect(submitter.early).toBe(1);
    vi.restoreAllMocks();
  });

  it('schickt ohne Geduld alles sofort und hält an, solange zwei Bilder unterwegs sind', async () => {
    const { submitter, log, zeichne, fertig } = karte(false);
    submitter.frame(() => zeichne('a'));
    expect(submitter.behind).toBe(false);
    submitter.frame(() => zeichne('b'));
    expect([submitter.behind, log.length]).toEqual([true, 2]);
    await fertig();
    expect(submitter.behind).toBe(false);
    expect(submitter.open).toBe(0);
  });
});
