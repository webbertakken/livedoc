// A copy left behind whose client ids the state by now holds other changes under (docs/specs/006-document/
// kinds-outside-the-canvas.md "Whose id a change is under"): merged as it is, Yjs would pass over them without a word.
// Its changes are made again on that state under a new client, one by one as they were.
import { mergeUpdates, applyUpdate } from 'yjs';
import { CarriedUpdates, heldJustSo, isHeldOtherwise } from '@livedoc/live-updates';
import { debugLog } from '@/lib/debug-log';
import type { LiveTabCopy } from './live-tab-copies';
import type { LiveTabClientKind } from './live-tab-room-types';
import { clientOfBytes } from './unconfirmed-steps';

/** The changes a copy holds, one by one where it tells them apart. */
export const stepsOfCopy = ({ steps, update }: LiveTabCopy): readonly Uint8Array[] =>
  steps?.length ? steps : [update];

/** The copy as it can be merged into the state. */
export function copyMadeAgain(
  kind: Pick<LiveTabClientKind<string>, 'load' | 'carriedValue' | 'tag'>,
  copy: LiveTabCopy,
  state: Uint8Array,
): LiveTabCopy {
  const made = stepsOfCopy(copy);
  if (!isHeldOtherwise(state, made)) return copy;
  const doc = kind.load([state]);
  const carried = new CarriedUpdates(kind.carriedValue, heldJustSo(state, made));
  // The same in every browser tab that finds the copy, so what two of them send is there once.
  const client = clientOfBytes(made);
  const steps = made.flatMap((step) => {
    const again = carried.carry([step], doc, client);
    if (again.update) applyUpdate(doc, again.update);
    carried.keep(again);
    return again.update ?? [];
  });
  doc.destroy();
  debugLog(`${kind.tag} local-copy made-again`, { tabId: copy.tabId, changes: steps.length });
  return { ...copy, update: mergeUpdates(steps), steps };
}
