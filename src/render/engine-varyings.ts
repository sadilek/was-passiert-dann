import * as THREE from 'three/webgpu';
import { T, type N } from './engine-tsl.ts';

const lean = new WeakSet<object>();
let patched = false;

/**
 * What a vertex hands to the pixels lies in the geometry buffer of the graphics chip, and on a tablet that buffer counts
 * against the memory of the graphics process. three hands over the same thing several times: the position in the world,
 * the position seen from the camera, that one negated, the normal seen from the camera and the normal in the world,
 * fifteen numbers of the seventeen a surface usually has. For this renderer it is position in the world and normal seen
 * from the camera only; the pixel works out the other three. The picture stays the same, the buffer is a quarter smaller.
 */
export function leanVaryings(renderer: THREE.WebGPURenderer): void {
  lean.add(renderer);
  if (patched) return;
  patched = true;
  const type = (THREE as N).VaryingNode.prototype;
  const setup = type.setup;
  type.setup = function (this: N, builder: N) {
    return (lean.has(builder.renderer) && fromTheRest(this, builder)) || setup.call(this, builder);
  };
}

/** Two ways to the same value: the vertex reads what it has, the pixel works it out. A varying is the other way round. */
class ByStage extends (THREE as N).Node {
  constructor(readonly vertex: N, readonly pixel: N) {
    super(vertex.nodeType);
  }
  generateNodeType(builder: N): string {
    return this.vertex.getNodeType(builder);
  }
  /** Only the way that is taken, or the vertex would hand over what the other one needs. */
  analyze(builder: N): void {
    this.way(builder).build(builder);
  }
  generate(builder: N, output: string): string {
    return this.way(builder).build(builder, output);
  }
  private way(builder: N): N {
    return builder.shaderStage === 'fragment' ? this.pixel : this.vertex;
  }
}

/** The same value from what the pixel has anyway; null if this one has to be handed over. */
function fromTheRest(varying: N, builder: N): N | null {
  const m = builder.material;
  if (!m || m.vertexNode) return null;
  // sprites turn towards the camera after the step into its space, and so have no position in the world to start from
  if (m.setupPositionView !== THREE.NodeMaterial.prototype.setupPositionView) return null;
  switch (varying.name) {
    case 'v_positionView': return new ByStage(varying.node, T.cameraViewMatrix.mul(T.vec4(T.positionWorld, 1)).xyz);
    case 'v_positionViewDirection': return new ByStage(varying.node, T.positionView.negate());
    case 'v_normalWorldGeometry': return new ByStage(varying.node, T.normalViewGeometry.transformNormalByInverseViewMatrix(T.cameraViewMatrix));
    default: return null;
  }
}
