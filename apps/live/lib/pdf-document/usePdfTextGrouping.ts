'use client';

// Format > Split box and Format > Join boxes (docs/specs/035-pdf-documents/editing-text.md "Split and Join"): the box
// holding the caret parted where the caret is, and the boxes chosen with it joined, each one live change and one step
// of this person's undo, shared at once. Each is unavailable where it can't be made: no caret, a box of one fragment,
// fewer than two boxes, or a box that is not text as the file has it. Words typed are written first. Counted, logged
// and said once made; a refusal is logged by its name.
import { useMemo, useSyncExternalStore } from 'react';
import { PdfChangeset, type PdfChange, type TextBox } from '@livedoc/pdf-documents';
import { useToast } from '@/hooks/ui/useToast';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';
import { TEXT_JOIN_BOXES, TEXT_SPLIT_BOX } from './pdf-menus';
import { textBoxId } from './pdf-text-edit-changes';
import { asTheFileHasIt, joinChanges, pdfGroupedMessage, splitChanges } from './pdf-text-grouping';
import { PDF_LOCAL_ORIGIN } from './pdf-undo';
import type { PdfTextCaretAt } from './pdf-text-caret-store';
import type { PdfTextJoinChosen } from './pdf-text-join-choice';
import type { PdfTextEdits, PdfTextLive } from './usePdfTextEdits';

const NONE: OfficeActions = {};

/** The boxes to join: those chosen, with the caret's where it is on their page, in the page's order of boxes. */
function toJoin(
  chosen: PdfTextJoinChosen | null,
  at: PdfTextCaretAt | null,
): { page: number; boxes: TextBox[] } | null {
  if (!chosen) return null;
  const ids = new Set(chosen.boxes.map(textBoxId));
  if (at && at.page === chosen.page) ids.add(textBoxId(at.box));
  return { page: chosen.page, boxes: chosen.read.filter((box) => ids.has(textBoxId(box))) };
}

export function usePdfTextGrouping(
  live: Pick<PdfTextLive, 'binding' | 'pages' | 'undo'> | null,
  edits: PdfTextEdits,
  editing: boolean,
): OfficeActions {
  const { caret, join } = edits;
  const at = useSyncExternalStore(caret.subscribe, caret.get, () => null);
  const chosen = useSyncExternalStore(join.subscribe, join.get, () => null);
  const toast = useToast();

  return useMemo((): OfficeActions => {
    if (!editing || !live) return NONE;
    const { doc } = live.binding;
    const write = (
      page: number,
      changes: PdfChange[],
      change: 'split' | 'joined',
      count: number,
    ) => {
      const name = live.pages[page]!.name;
      const apply = () => PdfChangeset.apply(doc, changes, PDF_LOCAL_ORIGIN);
      const written = live.undo ? live.undo.step({ page: name }, apply) : apply();
      if (!written.ok) {
        debugLog(`[pdf] text-edit-failed page=${page + 1} reason=${written.refusal}`);
        return;
      }
      join.clear();
      track('Pdf', 'Changed', change === 'split' ? 'Text.Split' : 'Text.Joined');
      debugLog(`[pdf] text-group page=${page + 1} change=${change} boxes=${count}`);
      toast.success(pdfGroupedMessage(change, count));
    };

    const name = at ? live.pages[at.page]?.name : undefined;
    const split =
      at && name && asTheFileHasIt(edits, at.page, at.box)
        ? splitChanges(name, at.box, at.start)
        : null;

    const joining = toJoin(chosen, at);
    const joinName = joining ? live.pages[joining.page]?.name : undefined;
    const joinable = joining?.boxes.every((box) => asTheFileHasIt(edits, joining.page, box));
    const joined =
      joining && joinName && joinable ? joinChanges(doc, joinName, joining.boxes) : null;

    return {
      [TEXT_SPLIT_BOX]: {
        disabled: !split,
        run: () => {
          if (!at || !split) return;
          edits.settle();
          write(at.page, split, 'split', 2);
        },
      },
      [TEXT_JOIN_BOXES]: {
        disabled: !joined,
        run: () => {
          if (!joining || !joined) return;
          edits.settle();
          write(joining.page, joined, 'joined', joining.boxes.length);
        },
      },
    };
  }, [editing, live, at, chosen, edits, join, toast]);
}
