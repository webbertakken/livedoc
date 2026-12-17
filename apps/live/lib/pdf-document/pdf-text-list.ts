// A text box's lists (docs/specs/035-pdf-documents/editing-text.md "Lists"): Enter, ⇥ and ⇧⇥ in its caret's field, and
// Format > List on the paragraphs the selection touches. Each is one edit of the box, its caret placed where the change
// leaves it, logged by its change; Format > List is counted. A change that would pass the box's limit is not made.
import {
  BoxList,
  BoxText,
  PDF_TEXT_BOX_MAX_CHARS,
  type ListChange,
  type ListEdit,
  type ListKind,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';
import { TEXT_LIST_ITEMS } from './pdf-menus';
import type { PdfTextCaretAt, PdfTextCaretPlace } from './pdf-text-caret-store';
import { textEditKey } from './pdf-text-edit-changes';
import type { PdfTextEdits } from './usePdfTextEdits';

export type PdfListKeyEdit = ListEdit & { readonly change: ListChange };

/** A key pressed in a box's caret field, as much of it as a list reads. */
export type PdfListKey = {
  readonly key: string;
  readonly shiftKey: boolean;
  readonly nativeEvent: { readonly isComposing: boolean };
  readonly currentTarget: { readonly selectionStart: number; readonly selectionEnd: number };
};

/**
 * The list change a key makes in the box's words at the field's selection: Enter continues or ends a list, ⇥ and ⇧⇥
 * indent and outdent; null where the key is no list's, or an input method is composing, so it does what it does
 * elsewhere.
 */
export function listKeyOf(event: PdfListKey, words: BoxText): PdfListKeyEdit | null {
  if (event.nativeEvent.isComposing) return null;
  const { selectionStart: start, selectionEnd: end } = event.currentTarget;
  if (event.key === 'Enter' && !event.shiftKey) return BoxList.enter(words, start, end);
  if (event.key !== 'Tab') return null;
  const edit = BoxList.indent(words, start, end, event.shiftKey ? -1 : 1);
  return edit ? { ...edit, change: event.shiftKey ? 'outdented' : 'indented' } : null;
}

/** The change's words fit in a box. */
export const listFits = (edit: ListEdit): boolean =>
  BoxText.plain(edit.words).length <= PDF_TEXT_BOX_MAX_CHARS;

export const logList = (page: number, change: ListChange) =>
  debugLog(`[pdf] text-list page=${page + 1} change=${change}`);

/** Format > List's items for the caret's box: each checked where every touched paragraph holds it. */
export function textListActions(
  edits: Pick<PdfTextEdits, 'texts' | 'edit'>,
  at: PdfTextCaretAt,
  refocus: (to?: PdfTextCaretPlace) => void,
): OfficeActions {
  const words = edits.texts.get(textEditKey(at.page, at.box)) ?? at.box.runs;
  const held = BoxList.kindOf(words, at.start, at.end);
  return Object.fromEntries(
    (Object.entries(TEXT_LIST_ITEMS) as [ListKind, string][]).map(([kind, item]) => [
      item,
      {
        checked: held === kind,
        run: () => {
          const set = BoxList.set(words, at.start, at.end, kind);
          if (!set.changed || !listFits(set)) {
            refocus();
            return;
          }
          edits.edit(at.page, at.box, set.words);
          track('Pdf', 'Changed', 'Text.Listed');
          logList(at.page, kind);
          refocus({ value: BoxText.plain(set.words), start: set.start, end: set.end });
        },
      },
    ]),
  );
}
