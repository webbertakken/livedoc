// Split box and Join boxes as live changes (docs/specs/035-pdf-documents/editing-text.md "Split and Join";
// live-editing-and-storage.md "The layout"): a split puts both boxes under their first fragments, a join puts the one
// box and takes the others' groupings away, as one changeset. Only text as the file has it is split or joined: a box
// holding an edit, or an added one, is neither. Pure.
import type * as Y from 'yjs';
import {
  ObjectKey,
  ObjectName,
  PdfChange,
  TextBoxGrouping,
  type PageName,
  type TextBox,
} from '@livedoc/pdf-documents';
import { textEditKey } from './pdf-text-edit-changes';
import type { PdfTextEdits } from './usePdfTextEdits';

/** Whether a box is text as the file has it: of typed text, not added, holding no edit. */
export const asTheFileHasIt = (
  edits: Pick<PdfTextEdits, 'texts'>,
  page: number,
  box: TextBox,
): boolean => box.readable && !box.added && !edits.texts.has(textEditKey(page, box));

/** The changes that split `box` at the caret, `offset` in its words; null where it is not split. */
export function splitChanges(page: PageName, box: TextBox, offset: number): PdfChange[] | null {
  const parts = TextBoxGrouping.splitAt(box, offset);
  return parts ? parts.map((lines) => PdfChange.groupTextBox(page, lines)) : null;
}

/** The changes that join `boxes`, in the order given; null where they are not joined. */
export function joinChanges(
  doc: Y.Doc,
  page: PageName,
  boxes: readonly TextBox[],
): PdfChange[] | null {
  const lines = TextBoxGrouping.joined(boxes);
  if (!lines) return null;
  const groups = doc.getMap('boxes');
  const others = boxes
    .slice(1)
    .map((box) => box.fragments[0]!)
    .filter((first) => groups.has(ObjectKey.of(page, ObjectName.of(first))))
    .map((first) => PdfChange.ungroupTextBox(page, first));
  return [PdfChange.groupTextBox(page, lines), ...others];
}

/** What a polite message says once boxes are split or joined. */
export const pdfGroupedMessage = (change: 'split' | 'joined', count: number): string =>
  change === 'split' ? `Split into ${count} text boxes.` : `Joined ${count} text boxes.`;
