import type { PartInstance } from '../../sim/index.ts';
import { PartView } from '../view.ts';
import { tint } from './bahn.ts';

/** Cabinet in four heights. */
export class PodestView extends PartView {
  override modelFile(): string {
    return `podest_${Math.round(Number(this.params['hoehe']) * 100)}`;
  }

  override async load(part: PartInstance): Promise<void> {
    await super.load(part);
    this.group.traverse((o) => tint(o, part));
  }
}
