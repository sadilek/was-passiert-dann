import * as THREE from 'three/webgpu';
import { getPart, SimWorld } from '../sim/index.ts';
import type { Params } from '../sim/index.ts';
import { discard } from './engine-device.ts';
import { applyGlassModeTo } from './engine-materials.ts';
import { LightPool } from './engine-lights.ts';
import { blurred, drawNow } from './engine-shaders.ts';
import { T } from './engine-tsl.ts';
import type { N } from './engine-tsl.ts';
import { develop } from './post-grade.ts';
import type { ViewContext } from './view.ts';
import { createView } from './views/index.ts';

/** Small photo studio with its own light: parts in front of nothing, for the inventory bar. */
export class IconStudio {
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(24, 1, 0.05, 30);
  private stand = new THREE.Group();
  private ground: THREE.Mesh;
  private sun = new THREE.DirectionalLight(0xfff0dc, 3.4);
  private queue: Promise<unknown> = Promise.resolve();
  private ready = false;

  constructor(private renderer: THREE.WebGPURenderer, private loadModel: (f: string) => Promise<THREE.Group | null>, private preload: (f: string) => Promise<unknown>) {
    this.scene.name = 'Studio';
    this.scene.add(this.stand, this.sun, this.sun.target);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.radius = 5;
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.002;
    const shade = new THREE.ShadowNodeMaterial();
    shade.opacity = 0.35;
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(6, 6).rotateX(-Math.PI / 2), shade);
    this.ground.receiveShadow = true;
    this.scene.add(this.ground);
  }

  /** One after the other: they share the stage. */
  render(part: string, params: Params, size: number): Promise<string> {
    const job = this.queue.then(() => this.shoot(part, params, size));
    this.queue = job.catch(() => undefined);
    return job;
  }

  private async shoot(part: string, params: Params, size: number): Promise<string> {
    if (!this.ready) await this.light();
    const lights = new LightPool(0);
    const ctx: ViewContext = {
      scene: this.stand as unknown as THREE.Scene, loadModel: this.loadModel, now: () => 0, time: T.uniform(0), lights, shake: () => {}, preview: true, detail: () => 1,
    };
    const view = createView(ctx, part, { ...getPart(part).defaultParams, ...params });
    await this.preload(view.modelFile());
    const world = new SimWorld([{ id: 'icon', part, x: 0, y: 0, z: 0, yaw: view.iconYaw, params }]);
    try {
      const inst = world.part('icon');
      this.stand.add(view.group);
      await view.load(inst);
      view.update(inst, 1, 0, world);
      for (const o of view.objects()) applyGlassModeTo(o);
      this.stand.updateMatrixWorld(true);
      this.frame(view.objects());
      return await this.expose(size);
    } finally {
      discard(view);
      this.stand.clear();
      world.free();
    }
  }

  /** Three-quarter view from slightly above, as large as the frame allows. */
  private frame(objects: THREE.Object3D[]): void {
    const box = new THREE.Box3();
    const pts: THREE.Vector3[] = [];
    for (const o of objects) o.traverseVisible((c) => {
      const m = c as THREE.Mesh;
      if (!m.isMesh || m.userData['effect']) return;
      m.geometry.computeBoundingBox();
      const b = m.geometry.boundingBox!;
      for (let i = 0; i < 8; i++) {
        const p = new THREE.Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).applyMatrix4(m.matrixWorld);
        pts.push(p);
        box.expandByPoint(p);
      }
    });
    if (box.isEmpty()) box.set(new THREE.Vector3(-0.1, 0, -0.1), new THREE.Vector3(0.1, 0.1, 0.1));
    const c = box.getCenter(new THREE.Vector3());
    const cam = this.camera;
    const dir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(66), THREE.MathUtils.degToRad(-28));
    cam.position.copy(c).add(dir);
    cam.lookAt(c);
    cam.updateMatrixWorld(true);
    // Distance at which every corner is inside, then recentre once.
    const t = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * 0.9;
    let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
    const inv = new THREE.Matrix3().setFromMatrix4(cam.matrixWorldInverse);
    const local = pts.map((p) => p.clone().sub(c).applyMatrix3(inv));
    for (const p of local) {
      x0 = Math.min(x0, p.x);
      x1 = Math.max(x1, p.x);
      y0 = Math.min(y0, p.y);
      y1 = Math.max(y1, p.y);
    }
    const [mx, my] = [(x0 + x1) / 2, (y0 + y1) / 2];
    let d = 0.1;
    for (const p of local) d = Math.max(d, p.z + Math.max(Math.abs(p.x - mx), Math.abs(p.y - my)) / t);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    cam.position.copy(c).addScaledVector(dir, d).addScaledVector(right, mx).addScaledVector(up, my);
    cam.updateMatrixWorld(true);
    const r = box.getSize(new THREE.Vector3()).length() / 2 + 0.05;
    this.ground.position.y = box.min.y - 0.0005;
    this.sun.position.copy(c).add(new THREE.Vector3(-0.55, 1, 0.5).normalize().multiplyScalar(r * 4));
    this.sun.target.position.copy(c);
    const s = this.sun.shadow.camera;
    Object.assign(s, { left: -r * 1.4, right: r * 1.4, top: r * 1.4, bottom: -r * 1.4, near: r, far: r * 8 });
    s.updateProjectionMatrix();
    this.scene.updateMatrixWorld(true);
  }

  private async expose(size: number): Promise<string> {
    const { renderer } = this;
    const px = size * 2;
    const hdr = new THREE.RenderTarget(px, px, { type: THREE.HalfFloatType, samples: renderer.backend && (renderer.backend as N).isWebGLBackend ? 0 : 4 });
    const ldr = new THREE.RenderTarget(px, px, { type: THREE.UnsignedByteType, depthBuffer: false });
    const material = new THREE.NodeMaterial();
    material.name = 'Studio Entwicklung';
    material.fragmentNode = T.Fn(() => {
      const c = T.texture(hdr.texture, T.uv()).toVar();
      return T.vec4(develop(c.rgb.div(c.a.max(1e-3)), T.float(1), T.float(1.05), T.vec3(0)), c.a.clamp(0, 1));
    })();
    material.blending = THREE.NoBlending;
    const quad = new THREE.QuadMesh(material);
    const color = renderer.getClearColor(new THREE.Color() as never).clone();
    const alpha = renderer.getClearAlpha();
    const state = THREE.RendererUtils.resetRendererState(renderer as never, {} as never);
    let data: Uint8Array;
    try {
      renderer.setClearColor(0x000000, 0);
      renderer.setRenderTarget(hdr);
      drawNow(renderer, () => renderer.render(this.scene, this.camera));
      renderer.setRenderTarget(ldr);
      drawNow(renderer, () => quad.render(renderer as never));
    } finally {
      THREE.RendererUtils.restoreRendererState(renderer as never, state);
      renderer.setClearColor(color, alpha);
    }
    try {
      data = (await renderer.readRenderTargetPixelsAsync(ldr, 0, 0, px, px)) as Uint8Array;
    } finally {
      hdr.dispose();
      ldr.dispose();
      material.dispose();
    }
    const big = document.createElement('canvas');
    big.width = big.height = px;
    big.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(data.buffer as ArrayBuffer, data.byteOffset, px * px * 4), px, px), 0, 0);
    const out = document.createElement('canvas');
    out.width = out.height = size;
    const g = out.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(big, 0, 0, size, size);
    return out.toDataURL('image/png');
  }

  /** Softboxes on dark grey: a big one from the left, a strip on the right for edges, a dim ceiling. */
  private async light(): Promise<void> {
    const room = new THREE.Scene();
    const panel = (w: number, h: number, pos: [number, number, number], color: number, power: number): void => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
      m.position.set(...pos);
      m.lookAt(0, 0, 0);
      room.add(m);
    };
    room.add(new THREE.Mesh(new THREE.SphereGeometry(20), new THREE.MeshBasicMaterial({ color: 0x3a3a40, side: THREE.BackSide })));
    panel(7, 7, [-7, 6, 5], 0xfff4e4, 7);
    panel(2, 9, [8, 3, 1], 0xdce8ff, 9);
    panel(9, 4, [0, 9, -3], 0xffffff, 3);
    panel(5, 2, [2, 2, 9], 0xffffff, 1.6);
    // Bright paper below: otherwise upright chrome, which mirrors the floor, looks like dark blue paint.
    panel(26, 26, [0.01, -4, 0], 0xe2d6bd, 0.62);
    this.scene.environment = (await blurred(this.renderer, (gen, to) => gen.fromScene(room, 0.02, 0.1, 100, { renderTarget: to } as never) as never)).texture;
    this.scene.environmentIntensity = 0.9;
    this.ready = true;
  }
}
