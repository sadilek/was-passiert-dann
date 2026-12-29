import * as THREE from 'three/webgpu';
import { DynamicLighting } from 'three/addons/lighting/DynamicLighting.js';
import DynamicLightsNode from 'three/addons/tsl/lighting/DynamicLightsNode.js';
import PointLightDataNode from 'three/addons/tsl/lighting/data/PointLightDataNode.js';
import { T } from './engine-tsl.ts';
import type { N } from './engine-tsl.ts';

/**
 * Lamps and flames. The key light keeps three's full model; for the others the tablet computes, per light and pixel, only
 * what differs from light to light, and nothing at all for lights that do not reach the surface. Highlights as in Karis,
 * "Optimizing PBR for Mobile": the same shape as GGX, with visibility and Fresnel approximated by one term.
 */
class PointLights extends PointLightDataNode {
  static get type(): string {
    return 'PointLights';
  }

  override setup(builder: N): N {
    const { lightingModel: model, reflectedLight, tableShadow, positionView } = builder.context;
    if (!tableShadow || !model || model.clearcoat || model.sheen || model.iridescence || model.anisotropy) return super.setup(builder);
    const self = this as N;
    const p = positionView ?? T.positionView;
    const diffuse = T.vec3(0).toVar();
    const specular = T.vec3(0).toVar();
    const a2 = T.roughness.max(0.045).pow(4).toVar();
    const k = T.roughness.mul(4).add(2).toVar();
    T.Loop(self.countNode, ({ i }: { i: N }) => {
      const light = self.positionsAndCutoffNode.element(i).toVar();
      const to = light.xyz.sub(p).toVar();
      const d2 = to.dot(to).max(1e-6).toVar();
      const facing = T.normalView.dot(to).toVar();
      const far = T.select(light.w.greaterThan(0), d2.div(light.w.mul(light.w)), T.float(0)).toVar();
      T.If(facing.greaterThan(0).and(far.lessThan(1)), () => {
        const l = to.mul(d2.inverseSqrt()).toVar();
        const window = far.mul(far).oneMinus().toVar();
        const e = self.colorsNode.element(i).mul(T.normalView.dot(l).mul(window.mul(window)).div(d2.max(0.01))).toVar();
        const h = l.add(T.positionViewDirection).normalize().toVar();
        const nh = T.normalView.dot(h).toVar();
        const lh = l.dot(h).toVar();
        const q = nh.mul(nh).mul(a2.sub(1)).add(1).toVar();
        diffuse.addAssign(e);
        specular.addAssign(e.mul(a2.div(q.mul(q).mul(lh.mul(lh).max(0.1)).mul(k))));
      });
    });
    reflectedLight.directDiffuse.addAssign(diffuse.mul(T.diffuseContribution).mul(0.96 / Math.PI));
    reflectedLight.directSpecular.addAssign(specular.mul(T.specularColorBlended).mul(1 / Math.PI));
    return undefined;
  }
}

/** The list of lights. Its shape never changes, not even without a single lamp, or materials would be compiled again. */
export class LightList extends DynamicLightsNode {
  constructor(options: { maxPointLights: number }) {
    super(options as never);
    (this as N)._dataNodes.set('PointLight', new (PointLights as N)(options.maxPointLights));
  }
}

export class Lighting extends DynamicLighting {
  override createNode(lights: THREE.Light[] = []): never {
    return new LightList((this as N).options).setLights(lights as never) as never;
  }
}
