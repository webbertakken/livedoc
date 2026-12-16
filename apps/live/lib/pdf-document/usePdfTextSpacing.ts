'use client';

// The Spacing panel (docs/specs/035-pdf-documents/editing-text.md "The Spacing panel"): Format > Spacing opens the side
// panel on the right in Editing, following the caret from box to box; its fields read and change the caret's box's
// line spacing, space before and after, character spacing and horizontal scale (pdf-text-spacing.ts). Focus in it
// keeps the box open, as the toolbar's does. Closing it gives the caret its field back. Find's results opening on the
// right close it, as the comments panel opening does; its opening closes Find's results.
import { useMemo, useState, useSyncExternalStore } from 'react';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';
import { TEXT_SPACING } from './pdf-menus';
import { caretFormat } from './pdf-text-caret-format';
import { spacingShown, type SpacingField, type SpacingShown } from './pdf-text-spacing';
import type { PdfTextEdits } from './usePdfTextEdits';

export type PdfTextSpacing = {
  /** Whether the panel shows now. */
  readonly open: boolean;
  readonly close: () => void;
  /** The caret's box's spacing as the fields show it; null with no caret in a box. */
  readonly shown: SpacingShown | null;
  /** A field's value given to the caret's box; null takes its format away. */
  readonly set: (field: SpacingField, value: number | null) => void;
  readonly actions: OfficeActions;
  /** Changes each time a person opens the panel: focus moves into it. */
  readonly focusNonce: number;
};

export function usePdfTextSpacing({
  edits,
  editing,
  covered,
  onOpen,
}: {
  edits: PdfTextEdits;
  /** Whether the person is in Editing, where alone a caret stands in a box. */
  editing: boolean;
  /** Whether another panel holds the right now: Find's results, the comments panel. */
  covered: boolean;
  /** The panel opened: whatever held the right gives it up. */
  onOpen: () => void;
}): PdfTextSpacing {
  const { caret } = edits;
  const at = useSyncExternalStore(caret.subscribe, caret.get, () => null);
  const [opened, setOpened] = useState(false);
  const [focusNonce, setFocusNonce] = useState(0);
  const [wasCovered, setWasCovered] = useState(covered);
  // Another panel taking the right closes this one; its closing does not open it again.
  if (covered !== wasCovered) {
    setWasCovered(covered);
    if (covered) setOpened(false);
  }
  const open = opened && editing;

  return useMemo((): PdfTextSpacing => {
    const formatting = editing && at ? caretFormat(edits, at) : null;
    const close = () => {
      setOpened(false);
      caret.refocus();
    };
    const set = (field: SpacingField, value: number | null) => {
      if (!formatting) return;
      if (field === 'spacing' || field === 'scale') formatting.setRuns({ [field]: value });
      else formatting.setBox({ [field]: value });
    };
    const actions: OfficeActions = editing
      ? {
          [TEXT_SPACING]: {
            run: () => {
              if (opened) return close();
              track('UI', 'Opened', 'PdfDocumentPanelSpacing');
              setOpened(true);
              setFocusNonce((n) => n + 1);
              onOpen();
            },
            checked: open,
          },
        }
      : {};
    return {
      open,
      close,
      shown: formatting ? spacingShown(formatting.format, formatting.common) : null,
      set,
      actions,
      focusNonce,
    };
  }, [editing, at, edits, caret, opened, open, onOpen, focusNonce]);
}
