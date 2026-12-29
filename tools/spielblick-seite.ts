import { PerspectiveCamera } from 'three/webgpu';
import { Save } from '../src/game/save.ts';
import { Session } from '../src/game/session.ts';
import { LEVELS } from '../src/levels/index.ts';
import { CameraRig } from '../src/render/camera.ts';
import type { CameraPose, Engine } from '../src/render/engine.ts';
import { initPhysics } from '../src/sim/index.ts';
import { App } from '../src/ui/app.ts';
import { loadDrawings } from '../src/ui/pictures.ts';
import type { Spielblick } from './spielblick.ts';

/**
 * Runs in the page instead of src/main.ts, see tools/spielblick.ts: the real interface with no graphics behind it. It
 * opens a level as the game does and says where the player sits then.
 */
const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const camera = new PerspectiveCamera(40, innerWidth / innerHeight, 0.02, 50);
const controls = new CameraRig(camera, canvas);
const set = (c: CameraPose): void => {
  controls.set(c);
  controls.update(0);
  camera.updateMatrixWorld();
};
const known: Partial<Record<keyof Engine, unknown>> = { camera, controls, recovering: false, shaderStand: { fertig: 1, gesamt: 1 }, setCamera: set, flyTo: async (c: CameraPose) => set(c) };
// Everything else the interface wants from the engine is only to be seen.
const engine = new Proxy(known, { get: (o, k) => (k in o ? o[k as keyof Engine] : async () => undefined) }) as unknown as Engine;

document.querySelector('#laden')?.setAttribute('hidden', '');
await Promise.all([initPhysics(), loadDrawings(), ...[...document.fonts].map((f) => f.load().catch(() => null))]);
const app = new App(new Session(), engine, new Save(), LEVELS, canvas, true);

/** Both are nobody else's business, therefore private. */
const { seat, covers } = app as unknown as { seat(): CameraPose; covers(): Spielblick['covers'] };
(window as unknown as { blick: unknown }).blick = async (n: number): Promise<Spielblick> => {
  await app.openLevel(n);
  return { pose: seat.call(app), covers: covers.call(app) };
};
