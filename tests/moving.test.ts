import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { subdivide } from '../src/render/moving.ts';

/** Fan of long triangles, like a cloth after simplification. */
function fan(n: number, r: number): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], index: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * i) / n;
    pos.push(r * Math.cos(a), 0, -r * Math.sin(a));
    uv.push(Math.cos(a), Math.sin(a));
    if (i > 1) index.push(0, i - 1, i);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

function measure(g: THREE.BufferGeometry) {
  const p = g.getAttribute('position'), ix = g.index!.array;
  const v = (i: number) => new THREE.Vector3().fromBufferAttribute(p as THREE.BufferAttribute, i);
  const edges = new Map<string, number>();
  let area = 0, longest = 0, up = true;
  for (let t = 0; t < ix.length; t += 3) {
    const q = [v(ix[t]!), v(ix[t + 1]!), v(ix[t + 2]!)] as const;
    const c = q[1].clone().sub(q[0]).cross(q[2].clone().sub(q[0]));
    area += c.length() / 2;
    up &&= c.y > 0;
    for (let k = 0; k < 3; k++) {
      const [a, b] = [ix[t + k]!, ix[t + ((k + 1) % 3)]!];
      longest = Math.max(longest, q[k]!.distanceTo(q[(k + 1) % 3]!));
      const key = a < b ? `${a},${b}` : `${b},${a}`;
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  }
  return { area, longest, up, rim: [...edges.values()].filter((n) => n === 1).length, over: [...edges.values()].filter((n) => n > 2).length };
}

describe('subdivide', () => {
  it('teilt lange Kanten ohne Risse, Fläche und Drehsinn bleiben', () => {
    const g = fan(24, 0.08);
    const before = measure(g);
    const after = measure(subdivide(g, new THREE.Vector3(1, 1, 1), 0.015));
    expect(before.longest).toBeGreaterThan(0.15);
    expect(after.longest).toBeLessThanOrEqual(0.015);
    expect(after.area).toBeCloseTo(before.area, 8);
    expect(after.up).toBe(true);
    expect(after.over).toBe(0);
    // Every rim edge (0.0209 m) is halved once; more open edges would be cracks.
    expect(after.rim).toBe(48);
  });
  it('rechnet in Metern und lässt feine Netze unberührt', () => {
    const g = fan(24, 0.08);
    expect(subdivide(g, new THREE.Vector3(0.05, 0.05, 0.05), 0.015)).toBe(g);
  });
});
