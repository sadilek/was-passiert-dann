import type { Placement, WorldId } from '../sim/index.ts';
import { cleanParts, WORLD_IDS } from './save.ts';

export interface SharedMachine { name: string; world: WorldId; parts: Omit<Placement, 'id'>[] }

const LIMIT = 200_000;

/**
 * Text form of a machine for links and chats: "z" + base64url(deflate(JSON)). The JSON is an array with positions in
 * grid cells to keep it short: [version, name, world index, [[part, x, y, z, yaw, params?], …]].
 */
export async function encodeMachine(m: SharedMachine): Promise<string> {
  const g = (v: number) => Math.round(v * 20);
  const json = JSON.stringify([1, m.name, WORLD_IDS.indexOf(m.world), m.parts.map((p) => [
    p.part, g(p.x), g(p.y), g(p.z), p.yaw, ...(p.params && Object.keys(p.params).length ? [p.params] : []),
  ])]);
  const bytes = await pipe(new TextEncoder().encode(json), new CompressionStream('deflate-raw'));
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return `z${btoa(s).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')}`;
}

/** Accepts the bare text, a "#maschine=" fragment or a whole link. Returns null for anything else. */
export async function decodeMachine(text: string): Promise<SharedMachine | null> {
  const code = /(?:#maschine=|^)(z[\w-]+)\s*$/.exec(text.trim())?.[1];
  if (!code || code.length > LIMIT) return null;
  try {
    const raw = atob(code.slice(1).replaceAll('-', '+').replaceAll('_', '/'));
    const bytes = await pipe(Uint8Array.from(raw, (c) => c.charCodeAt(0)), new DecompressionStream('deflate-raw'), LIMIT);
    const d: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (!Array.isArray(d) || d[0] !== 1 || !Array.isArray(d[3])) return null;
    const parts = cleanParts(d[3].map((p: unknown) => (Array.isArray(p) ? {
      part: p[0], x: p[1] / 20, y: p[2] / 20, z: p[3] / 20, yaw: p[4], params: p[5],
    } : null)));
    return { name: String(d[1] ?? '').slice(0, 60) || 'Geteilte Maschine', world: WORLD_IDS[d[2]] ?? 'werkstatt', parts };
  } catch {
    return null;
  }
}

async function pipe(data: Uint8Array<ArrayBuffer>, through: CompressionStream | DecompressionStream, limit = Infinity): Promise<Uint8Array> {
  const reader = new Blob([data]).stream().pipeThrough(through).getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) throw new Error('zu groß');
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}
