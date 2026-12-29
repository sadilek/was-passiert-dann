import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** Block sizes that the GPU format of a KTX2 file asks for: WebGPU refuses textures that end in the middle of a block. */
function block(ktx2: Buffer): [width: number, height: number, block: number, format: number] {
  const format = ktx2.readUInt32LE(12);
  // 0 = Basis (ETC2, 4×4, or BC7 and ASTC 4×4 elsewhere), 165/166 = ASTC 6×6, 123 = RGB9E5 without blocks
  const size = ({ 0: 4, 165: 6, 166: 6, 123: 1 } as Record<number, number>)[format] ?? 0;
  return [ktx2.readUInt32LE(20), ktx2.readUInt32LE(24), size, format];
}

function* textures(file: string): Generator<[name: string, data: Buffer]> {
  const b = readFileSync(file);
  if (file.endsWith('.ktx2')) return void (yield [file, b]);
  const length = b.readUInt32LE(12), bin = 28 + length;
  const j = JSON.parse(b.subarray(20, 20 + length).toString()) as {
    images?: { name?: string; mimeType: string; bufferView: number }[]; bufferViews: { byteOffset?: number; byteLength: number }[];
  };
  for (const i of j.images ?? []) {
    const v = j.bufferViews[i.bufferView]!, at = bin + (v.byteOffset ?? 0);
    yield [`${file} ${i.name ?? ''} ${i.mimeType}`, b.subarray(at, at + v.byteLength)];
  }
}

const dir = 'public/tablet';
const files = existsSync(dir) ? readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((f) => /\.(ktx2|glb)$/.test(f)).map((f) => join(dir, f)) : [];

describe('Tablet-Satz', () => {
  it('enthält nur Texturen, deren Seiten aus ganzen Blöcken bestehen', () => {
    const bad: string[] = [];
    let n = 0;
    for (const f of files) for (const [name, data] of textures(f)) {
      n++;
      if (data.readUInt32BE(0) !== 0xab4b5458) { bad.push(`${name}: kein KTX2`); continue; }
      const [w, h, size, format] = block(data);
      if (!size) bad.push(`${name}: unbekanntes Format ${format}`);
      else if (w % size || h % size) bad.push(`${name}: ${w}×${h}, Blöcke ${size}×${size}`);
    }
    expect(bad).toEqual([]);
    expect(n).toBeGreaterThan(files.length);
  });
  it('reicht in keinem Shader einen Wert doppelt vom Eckpunkt zum Bildpunkt weiter (src/render/engine-varyings.ts)', () => {
    for (const f of readdirSync(`${dir}/shader`)) {
      const { modules } = JSON.parse(readFileSync(`${dir}/shader/${f}`, 'utf8')) as { modules: string[] };
      const handed = modules.filter((m) => m.includes('@fragment')).map((m) => [...m.slice(m.indexOf('@fragment')).split('->')[0]!.matchAll(/@location\( \d+ \)(?: @interpolate\([^)]*\))? (v_\w+)/g)].map((x) => x[1]));
      if (!f.startsWith('etappe-')) expect(handed.flat().includes('v_positionWorld'), f).toBe(true); // a stage only has what no room has
      expect(handed.filter((v) => v.includes('v_positionView') || v.includes('v_positionViewDirection')), f).toEqual([]);
    }
  });
});
