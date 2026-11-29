// A selection's move reports once for the batch (docs/specs/013-workspace/explorer-selection.md "Acting on the
// selection"): each document's own move tells the batch how it went instead of toasting, and once every one has, the
// batch says "3 documents moved to <place>" with one Undo that moves them all back, as one batch again.
import {
  documentCount,
  documentsMovedMessage,
  type MoveDestination,
} from '@/lib/document-toast-copy';
import { debugLog } from '@/lib/debug-log';
import type { useToast } from '@/hooks/ui/useToast';

/** How one document's move tells its batch how it went. */
export type MoveBatch = {
  /** It landed at `dest`; `moveBack` returns it where it was, reporting to the batch it is given. */
  landed: (id: string, dest: MoveDestination, moveBack?: (batch: MoveBatch) => void) => void;
  refused: (id: string) => void;
};

type BatchToast = Pick<
  ReturnType<typeof useToast>,
  'action' | 'dismissAction' | 'success' | 'error'
>;

export function startMoveBatch(toast: BatchToast, ids: readonly string[], undo = false): MoveBatch {
  const waiting = new Set(ids);
  const landed: { id: string; moveBack?: (batch: MoveBatch) => void }[] = [];
  let refused = 0;
  let dest: MoveDestination = 'my-documents';

  const settle = () => {
    debugLog(
      `[explorer-selection] action=${undo ? 'move-back' : 'move'} count=${ids.length} refused=${refused}`,
    );
    if (refused > 0) {
      toast.error(`${documentCount(refused)} couldn't be moved${undo ? ' back' : ''}. Try again.`);
    }
    if (landed.length === 0) return;
    if (undo) {
      toast.success(`${documentCount(landed.length)} moved back`);
      return;
    }
    const message = documentsMovedMessage(landed.length, dest);
    const backs = landed.map((l) => l.moveBack);
    if (!backs.every((b) => b !== undefined)) {
      toast.success(message);
      return;
    }
    const moved = landed.map((l) => l.id);
    const key = `documents-moved:${moved.join(',')}`;
    toast.action({
      key,
      message,
      actions: [
        {
          label: 'Undo',
          ariaLabel: `Undo: move ${documentCount(moved.length)} back`,
          onSelect: () => {
            toast.dismissAction(key);
            const back = startMoveBatch(toast, moved, true);
            backs.forEach((moveBack) => moveBack(back));
          },
        },
      ],
    });
  };

  const report = (id: string, did: () => void) => {
    if (!waiting.delete(id)) return;
    did();
    if (waiting.size === 0) settle();
  };

  return {
    landed: (id, at, moveBack) =>
      report(id, () => {
        dest = at;
        landed.push({ id, moveBack });
      }),
    refused: (id) => report(id, () => (refused += 1)),
  };
}
