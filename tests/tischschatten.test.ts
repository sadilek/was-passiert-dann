import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { Squares, TABLE, Watch } from '../src/render/environment-moved.ts';

const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): THREE.Box3 => new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1));

/** Is this point of the table (metres) inside one of the rectangles that would be drawn? */
function covered(s: Squares, x: number, z: number): number {
  const [u, v] = [x / TABLE.x + 0.5, z / TABLE.y + 0.5];
  let n = 0;
  s.rects((u0, v0, u1, v1) => { if (u >= u0 && u < u1 && v >= v0 && v < v1) n++; });
  return n;
}

describe('Tischschatten: Kacheln', () => {
  it('deckt jeden Punkt ab, auf den der Schatten fallen kann, und jeden nur einmal', () => {
    const light = new THREE.Vector3(-0.91, -0.37, 0.18).normalize();
    const b = box(0.2, 0.02, -0.1, 0.26, 0.5, -0.04);
    const s = new Squares();
    s.cast(b, light, false, 0.03);
    for (let i = 0; i <= 6; i++) for (let k = 0; k <= 20; k++) for (let j = 0; j <= 6; j++) {
      const y = 0.02 + (0.48 * k) / 20;
      const x = 0.2 + 0.01 * i - (light.x / light.y) * y;
      const z = -0.1 + 0.01 * j - (light.z / light.y) * y;
      if (Math.abs(x) < TABLE.x / 2 && Math.abs(z) < TABLE.y / 2) expect(covered(s, x, z)).toBe(1);
    }
    expect(s.share).toBeLessThan(0.25);
  });

  it('rechnet bei einer Lampe mit dem Schattenwurf nach außen', () => {
    const lamp = new THREE.Vector3(-0.12, 1.58, -0.2);
    const s = new Squares();
    s.cast(box(0.5, 0.3, 0.1, 0.55, 0.4, 0.15), lamp, true, 0.027);
    const k = lamp.y / (lamp.y - 0.4);
    expect(covered(s, lamp.x + (0.55 - lamp.x) * k, lamp.z + (0.15 - lamp.z) * k)).toBe(1);
    expect(covered(s, 0.2, -0.1)).toBe(0);
  });

  it('gibt den ganzen Tisch als ein Rechteck aus', () => {
    const seen: number[][] = [];
    new Squares().fill().rects((...r) => seen.push(r));
    expect(seen).toEqual([[0, 0, 1, 1]]);
  });
});

describe('Tischschatten: was sich bewegt', () => {
  const mesh = (x: number): THREE.Mesh => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshStandardNodeMaterial());
    m.castShadow = true;
    m.position.set(x, 0.05, 0);
    return m;
  };
  const look = (w: Watch, s: THREE.Scene, time = 0): number[] => {
    s.updateMatrixWorld();
    return w.look(s, time, 0.001).map((b) => +b.getCenter(new THREE.Vector3()).x.toFixed(3));
  };

  it('meldet den alten und den neuen Ort, Verschwundenes und nichts, solange alles steht', () => {
    const [w, s, a, b] = [new Watch(), new THREE.Scene(), mesh(0.5), mesh(-0.5)];
    s.add(a, b);
    expect(look(w, s)).toEqual([0.5, -0.5]);
    expect(look(w, s, 1)).toEqual([]);
    a.position.x = 0.7;
    expect(look(w, s, 2).sort()).toEqual([0.5, 0.7]);
    b.visible = false;
    expect(look(w, s, 3)).toEqual([-0.5]);
    s.remove(a);
    expect(look(w, s, 4)).toEqual([0.7]);
  });

  it('meldet von vielen Schnipseln nur die, die noch fliegen', () => {
    const [w, s] = [new Watch(), new THREE.Scene()];
    const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.02, 0.02), new THREE.MeshStandardNodeMaterial(), 3);
    m.castShadow = true;
    const put = (i: number, x: number): void => { m.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, 0.1, 0)); m.instanceMatrix.needsUpdate = true; };
    [0.1, 0.2, 0.3].forEach((x, i) => put(i, x));
    s.add(m);
    expect(look(w, s)).toHaveLength(3);
    put(1, 0.25);
    expect(look(w, s, 1).sort()).toEqual([0.2, 0.25]);
  });
});
