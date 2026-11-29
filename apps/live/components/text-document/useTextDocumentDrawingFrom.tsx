'use client';

// Insert > Drawing > From a LiveDoc document (docs/specs/034-text-documents/objects.md "Inserting and editing"): an
// Editor's, where a drawing may be started; its dialog (loaded on first use) hands back a canvas's elements, and the
// drawing starts from their copy at the caret, as New starts one. Counted once a tab is taken.
import { useCallback, useState, type ReactNode } from 'react';
import type { Element } from '@livedoc/document';
import { lazyPart } from '@/lib/lazy-part';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';
import { DRAWING_FROM_ITEM } from './useTextDocumentDrawings';

const TextDocumentDrawingFromDialog = lazyPart('TextDocumentDrawingFromDialog', () =>
  import('./TextDocumentDrawingFromDialog').then((m) => m.TextDocumentDrawingFromDialog),
);

export function useTextDocumentDrawingFrom({
  ownerId,
  start,
  onClosed,
}: {
  ownerId: string;
  // Starts a drawing from a canvas's elements; null where none may be put in.
  start: ((from: readonly Element[]) => void) | null;
  // Gives the writing the keys back once the dialog is gone without a drawing.
  onClosed: () => void;
}): { actions: OfficeActions; dialog: ReactNode } {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => {
    setOpen(false);
    onClosed();
  }, [onClosed]);
  const actions: OfficeActions = start ? { [DRAWING_FROM_ITEM]: { run: () => setOpen(true) } } : {};
  const dialog =
    open && start ? (
      <TextDocumentDrawingFromDialog
        ownerId={ownerId}
        onTake={(from) => {
          setOpen(false);
          track('UI', 'Used', 'TextDocumentDrawingFromLiveDoc');
          start(from);
        }}
        onClose={close}
      />
    ) : null;
  return { actions, dialog };
}
