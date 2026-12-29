import type * as THREE from 'three/webgpu';
import type { N } from './engine-tsl.ts';

/** What three changes while it draws and only sets back at the very end. */
export const STATE = [
  '_callDepth', '_currentRenderContext', '_currentRenderObjectFunction', '_handleObjectFunction', '_currentRenderBundle', '_currentSourceMaterial',
  '_renderTarget', '_activeCubeFace', '_activeMipmapLevel', '_outputRenderTarget', '_mrt', '_renderObjectFunction',
  'autoClear', 'autoClearColor', 'autoClearDepth', 'autoClearStencil', 'opaque', 'transparent', 'toneMapping', 'toneMappingExposure', 'outputColorSpace', 'dithering',
] as const;
const SCENE = ['background', 'backgroundNode', 'overrideMaterial'] as const;
/** What it borrows from the material of an object for the one that is drawn instead, as in shadow maps. */
const LENT = ['colorNode', 'depthNode', 'positionNode', 'side', 'displacementMap', 'displacementScale', 'displacementBias'] as const;

/** Remembers these properties. The result puts them back. */
function hold(o: N, keys: readonly string[]): () => void {
  const values = keys.map((k) => o[k]);
  return () => keys.forEach((k, i) => { o[k] = values[i]; });
}

/**
 * three counts how deep drawing is nested, and for every depth it prepares all objects anew, a thousand of them in a room.
 * There is no `finally`: if something throws in the middle of a picture, the count stays up, so the next picture prepares
 * everything once more, and nothing of it is ever freed. A single faulty part filled the 4 GB of a page within a minute, and
 * the page was gone. So
 *
 * - an object that cannot be drawn is left out, and everything else is still in the picture;
 * - if anything else throws, everything is put back as it was.
 *
 * Every fault is told once.
 *
 * If the card refuses a texture, for example because it does not know the format, three quietly takes a single black pixel,
 * the same for all of them, and destroys it together with the first one that is thrown away. After that every frame with
 * another one of them was lost. Now the pixel stays, and the refusal is told once for each format.
 *
 * And three notes for its statistics, with every buffer, texture and program, which pictures were being drawn when it was made.
 * A program stays for as long as the game runs, and with that note so did the room it was first used in, all its pictures
 * included. Nobody reads the note, so it stays empty.
 */
export class Guard {
  private told = new Set<string>();

  constructor(private readonly renderer: THREE.WebGPURenderer) {
    const r = renderer as N, { info, lighting } = r;
    /** For the scene that is being drawn: puts back what an object that failed half-way has left behind. */
    let tidy = (): void => {};

    const note = info._createResource, nothing: never[] = [];
    info._createResource = (resource: unknown, type: string, size: number) => {
      const calls = info._calls;
      info._calls = nothing;
      try {
        note.call(info, resource, type, size);
      } finally {
        info._calls = calls;
      }
    };

    const { backend } = r;
    if (backend?.isWebGPUBackend) {
      const { textureUtils: utils, createTexture, destroyTexture } = backend;
      const substitute = (t: THREE.Texture): boolean => {
        const { texture } = backend.get(t);
        return [utils.defaultTexture, utils.defaultCubeTexture].some((all) => Object.values(all).some((d) => d !== t && backend.get(d).texture === texture));
      };
      backend.createTexture = (t: THREE.Texture, options: unknown) => {
        createTexture.call(backend, t, options);
        if (!backend.get(t).initialized) this.tell(backend.get(t).format, 'Die Grafikkarte nimmt Texturen in diesem Format oder dieser Größe nicht an');
      };
      backend.destroyTexture = (t: THREE.Texture, isDefault = false) => destroyTexture.call(backend, t, isDefault || substitute(t));
    }

    const drawScene = r._renderScene;
    r._renderScene = (scene: N, ...a: unknown[]) => {
      const state = hold(r, STATE), frame = r._nodes.nodeFrame, { renderId } = frame, calls = info._calls.length, lights = lighting._cache.length;
      const outer = tidy, source = r._currentSourceMaterial, lent = scene.overrideMaterial ? hold(scene.overrideMaterial, LENT) : null;
      tidy = () => {
        r._currentSourceMaterial = source;
        lent?.();
      };
      try {
        return drawScene.call(r, scene, ...a);
      } catch (e) {
        tidy();
        state();
        frame.renderId = renderId;
        info._calls.length = calls;
        while (lighting._cache.length > lights) lighting.finishRender(scene);
        throw e;
      } finally {
        tidy = outer;
      }
    };

    const drawObject = r.renderObject;
    // Written out, because this runs thousands of times per frame.
    r.renderObject = (object: N, scene: N, camera: N, geometry: N, material: N, group: N, lights: N, clipping: N = null, pass: N = null) => {
      const { side } = material;
      try {
        drawObject.call(r, object, scene, camera, geometry, material, group, lights, clipping, pass);
      } catch (e) {
        material.side = side;
        tidy();
        this.tell(e, `„${object.name || object.type}“ (${material.name || material.type}) lässt sich nicht zeichnen`);
      }
    };
  }

  /** Does something that draws. If it throws, the picture is lost, but not the next one. */
  try(scene: THREE.Scene, draw: () => void): void {
    const state = hold(this.renderer, STATE), kept = hold(scene, SCENE);
    try {
      draw();
    } catch (e) {
      state();
      kept();
      this.tell(e, 'Ein Bild ist ausgefallen');
    }
  }

  private tell(e: unknown, what: string): void {
    const key = `${what}: ${(e as Error)?.message ?? e}`;
    if (this.told.has(key) || this.told.size > 50) return;
    this.told.add(key);
    console.error(`[render] ${what}`, e);
  }
}
