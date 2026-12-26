// The changes made here that the room has not confirmed, one by one and in the order they were made (docs/specs/
// 006-document/kinds-outside-the-canvas.md "A change the room refuses"): a refusal then costs the one change that was
// refused, never what was written around it.
import { mergeUpdates } from 'yjs';
import type { LiveTabRefusal } from '@livedoc/api-schema';

// The most changes kept apart. Past it neighbours become one, so an hour offline costs what a minute does; a change
// refused then takes its neighbour along. Safe range: 128 to 4,096.
export const UNCONFIRMED_STEPS_MAX = 1_024;

export type UnconfirmedStep = {
  readonly update: Uint8Array;
  /**
   * The client a change of a local copy left behind is carried under, the same in every browser tab that finds the
   * copy: carried by two of them, it is in the document once. Null for a change made in this page.
   */
  readonly copyClient: number | null;
  /** Why the room refused it, once it was sent alone and refused. */
  refused: LiveTabRefusal | null;
};

// FNV-1a, for a number that is the same wherever the same bytes are.
export function clientOfBytes(updates: readonly Uint8Array[]): number {
  let hash = 0x811c9dc5;
  for (const update of updates)
    for (const byte of update) hash = Math.imul(hash ^ byte, 0x01000193) >>> 0;
  return hash;
}

export class UnconfirmedSteps {
  private steps: UnconfirmedStep[] = [];
  private taken = 0;

  add(update: Uint8Array, copyClient: number | null = null): UnconfirmedStep {
    const step: UnconfirmedStep = { update, copyClient, refused: null };
    this.steps.push(step);
    if (this.steps.length > UNCONFIRMED_STEPS_MAX && this.taken === 0) this.joinNeighbours();
    return step;
  }

  all(): readonly UnconfirmedStep[] {
    return [...this.steps];
  }

  /** The room holds these. */
  confirmed(held: readonly UnconfirmedStep[]): void {
    const gone = new Set(held);
    this.steps = this.steps.filter((step) => !gone.has(step));
  }

  /** The changes not taken before, for a new binding to carry; they stay kept here until it has. */
  take(): readonly UnconfirmedStep[] {
    const steps = this.steps.slice(this.taken);
    this.taken = this.steps.length;
    return steps;
  }

  private joinNeighbours(): void {
    const joined: UnconfirmedStep[] = [];
    for (let at = 0; at < this.steps.length; at += 2) {
      const [first, second] = [this.steps[at]!, this.steps[at + 1]];
      if (!second) joined.push(first);
      else if (first.copyClient !== second.copyClient) joined.push(first, second);
      else
        joined.push({
          update: mergeUpdates([first.update, second.update]),
          copyClient: first.copyClient,
          refused: first.refused ?? second.refused,
        });
    }
    this.steps = joined;
  }
}
