import type { PartInstance } from '../../sim/index.ts';
import { StromView } from './strom.ts';

/** Shows only the lettering of its own weight class. */
export class DruckplatteView extends StromView {
  override async load(part: PartInstance): Promise<void> {
    await super.load(part);
    const wanted = { 0.2: 'g02', 1: 'g1', 3: 'g3' }[part.params['gewicht'] as number];
    for (const n of ['g02', 'g1', 'g3']) if (n !== wanted) this.find(n)?.removeFromParent();
  }
}
