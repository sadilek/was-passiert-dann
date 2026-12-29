import type { PartInstance } from '../../sim/index.ts';
import { StromView } from './strom.ts';

/** The lamp tells whether the magnet pulls, not whether there is a signal: with `ruhe: an` that is the opposite. */
export class MagnetView extends StromView {
  protected override lit(_key: 'channel' | 'ausgang', part: PartInstance): boolean {
    return part.state['on'] === true;
  }
}
