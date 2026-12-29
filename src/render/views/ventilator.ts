import * as THREE from 'three/webgpu';
import type { PartInstance, SimWorld } from '../../sim/index.ts';
import { effectMaterial, markEffect, ORDER } from '../engine-materials.ts';
import { T } from '../engine-tsl.ts';
import type { N } from '../engine-tsl.ts';
import { ramp, StromView } from './strom.ts';

const AXIS = 0.18;
const BLADES = 4;
/** Above this share of full speed the eye no longer sees blades but a shimmering disc. */
const BLUR = [0.22, 0.5] as const;

/**
 * Blades that dissolve into a disc when they turn too fast for the frame rate (they would seem to stand still or run
 * backwards), and ribbons of air that show where the wind blows and how far.
 */
export class VentilatorView extends StromView {
  private disc: THREE.Mesh | null = null;
  private wind: THREE.Mesh | null = null;
  private blur = T.uniform(0);
  private turn = T.uniform(0);
  private gust = T.uniform(0);
  private slow = 0;

  override async load(part: PartInstance): Promise<void> {
    await super.load(part);
    this.disc = this.makeDisc();
    this.wind = this.makeWind();
    this.group.add(this.disc, this.wind);
  }

  private makeDisc(): THREE.Mesh {
    // Lit like the brass of the blades: their colour times the light of the room, swept over the circle.
    const r = T.uv().y;
    const a = T.uv().x.mul(2 * Math.PI);
    const lobes = T.cos(a.sub(this.turn).mul(BLADES)).mul(0.5).add(0.5);
    const ribs = T.cos(a.mul(2).add(0.6)).mul(0.5).add(0.5).pow(3);
    const cover = r.smoothstep(0, 0.12).mul(r.smoothstep(1, 0.93));
    const m = new THREE.MeshStandardNodeMaterial({ color: 0xd8a24c, metalness: 1, roughness: 0.42, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    m.name = 'Flügelscheibe';
    const n = m as N;
    n.colorNode = T.vec3(0.8, 0.52, 0.2).mul(ribs.mul(0.5).add(0.75));
    n.opacityNode = cover.mul(lobes.mul(0.16).add(0.34).add(ribs.mul(0.12))).mul(this.blur);
    n.mrtNode = T.mrt({ velocity: T.vec4(0) }); // keep the motion of what is behind, as effects do
    this.owned.push(m);
    const mesh = new THREE.Mesh(ringGeometry(0.016, 0.1), m);
    mesh.position.set(0.013, AXIS, 0);
    mesh.visible = false;
    return markEffect(mesh);
  }

  private makeWind(): THREE.Mesh {
    const id = T.instanceIndex;
    const h = (k: number): N => T.hash(id.add(k));
    const life = this.ctx.time.mul(h(3).mul(0.35).add(0.95)).add(h(5)).fract();
    const angle = h(11).mul(2 * Math.PI);
    const radius = h(17).sqrt().mul(0.085).add(0.015);
    const length = h(23).mul(0.16).add(0.14);
    // Every point of a ribbon rides on the same slowly twisting, widening path.
    const path = (x: N): N => {
      const spread = x.mul(0.62).add(1).min(1.75);
      const swirl = angle.add(x.mul(2)).add(T.sin(x.mul(13).add(h(29).mul(6.3))).mul(0.16));
      return T.vec3(x, T.cos(swirl).mul(radius).mul(spread), T.sin(swirl).mul(radius).mul(spread));
    };
    const local = T.positionGeometry;
    const x = life.mul(1.12).add(0.05).add(local.x.mul(length));
    const centre = path(x);
    const along = path(x.add(0.01)).sub(centre).normalize();
    const eye = T.modelWorldMatrixInverse.mul(T.vec4(T.cameraPosition, 1)).xyz;
    const side = along.cross(eye.sub(centre)).normalize();
    const position = centre.add(side.mul(local.y.mul(h(31).mul(0.004).add(0.0035))));
    const shape = T.varying(life.smoothstep(0, 0.15).mul(life.smoothstep(1, 0.5)).mul(x.smoothstep(0.05, 0.1)));
    const across = T.uv().y.sub(0.5).abs().mul(2).oneMinus().pow(1.6);
    const ends = T.uv().x.smoothstep(0, 0.75).mul(T.uv().x.smoothstep(1, 0.88));
    const m = effectMaterial({
      color: T.vec3(0.8, 0.87, 0.92), opacity: across.mul(ends).mul(shape).mul(this.gust).mul(0.3), position, soft: 0.012, side: THREE.DoubleSide,
    });
    this.owned.push(m);
    const g = new THREE.InstancedBufferGeometry();
    const p = new THREE.PlaneGeometry(1, 1, 14, 1);
    g.index = p.index;
    for (const k of ['position', 'normal', 'uv'] as const) g.setAttribute(k, p.getAttribute(k));
    g.instanceCount = Math.round(30 * this.ctx.detail());
    const mesh = new THREE.Mesh(g, m);
    mesh.position.y = AXIS;
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.renderOrder = ORDER.smoke;
    return markEffect(mesh);
  }

  override update(part: PartInstance, alpha: number, dt: number, world: SimWorld): void {
    super.update(part, alpha, dt, world);
    const spin = part.state['spin'] as number;
    const blur = ramp(spin, ...BLUR);
    this.blur.value = blur;
    this.gust.value = spin * spin;
    this.slow += dt * 2.1 * spin;
    this.turn.value = this.slow;
    if (this.disc) this.disc.visible = blur > 0.01;
    if (this.wind) this.wind.visible = spin > 0.1;
    const rotor = this.nodes.get('rotor');
    if (rotor) rotor.visible = blur < 0.6;
  }
}

/** Flat ring in the y-z plane, u around, v outwards. */
function ringGeometry(r0: number, r1: number): THREE.BufferGeometry {
  const [seg, rad] = [72, 4];
  const [pos, nor, uv, idx] = [[], [], [], []] as [number[], number[], number[], number[]];
  for (let j = 0; j <= rad; j++) for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * 2 * Math.PI;
    const r = r0 + ((r1 - r0) * j) / rad;
    // Slightly conical, like the swept volume of twisted blades: catches the light differently above and below.
    pos.push(0.004 * Math.cos(a * 2), r * Math.cos(a), r * Math.sin(a));
    const tilt = 0.28;
    nor.push(Math.cos(tilt), Math.sin(tilt) * Math.cos(a), Math.sin(tilt) * Math.sin(a));
    uv.push(i / seg, j / rad);
    if (i < seg && j < rad) {
      const k = j * (seg + 1) + i;
      idx.push(k, k + 1, k + seg + 1, k + 1, k + seg + 2, k + seg + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}
