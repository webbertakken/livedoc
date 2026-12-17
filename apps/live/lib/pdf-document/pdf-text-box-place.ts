// A text box moved, resized, turned or deleted (docs/specs/035-pdf-documents/editing-text.md "Boxes as objects"): its
// words as they stand written with its new format, or with none left, at once: one live change and one step of this
// person's undo, counted and logged. A format the box already holds changes nothing.
import { BoxFormat, type BoxText, type TextBox } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { type PdfTextEdits } from './usePdfTextEdits';
import { textEditKey } from './pdf-text-edit-changes';

/** How a box's place changed. */
export type TextBoxPlaceChange = 'moved' | 'resized' | 'rotated';

// Each written out, so the telemetry dashboard's scan reads every event this can send.
const COUNT: Readonly<Record<TextBoxPlaceChange, () => void>> = {
  moved: () => track('Pdf', 'Changed', 'Text.Moved'),
  resized: () => track('Pdf', 'Changed', 'Text.Resized'),
  rotated: () => track('Pdf', 'Changed', 'Text.Rotated'),
};

type Edits = Pick<PdfTextEdits, 'texts' | 'formats' | 'restyle' | 'settle'>;

/** The box given `format`, its words kept, or `words` where they were just set; whether it changed. */
export function placeTextBox(
  edits: Edits,
  page: number,
  box: TextBox,
  format: BoxFormat | undefined,
  change: TextBoxPlaceChange,
  words?: BoxText,
): boolean {
  const key = textEditKey(page, box);
  if (!words && BoxFormat.same(format, edits.formats.get(key))) return false;
  edits.restyle(page, box, words ?? edits.texts.get(key) ?? box.runs, format);
  edits.settle();
  COUNT[change]();
  debugLog(`[pdf] text-place page=${page + 1} change=${change}`);
  return true;
}

/** The box's words all taken away: it draws nothing, and Undo brings it back. */
export function deleteTextBox(edits: Edits, page: number, box: TextBox): void {
  edits.restyle(page, box, [], edits.formats.get(textEditKey(page, box)));
  edits.settle();
  track('Pdf', 'Deleted', 'TextBox');
  debugLog(`[pdf] text-place page=${page + 1} change=deleted`);
}

/** Whether a box was deleted, or typed empty: its words, as typed, are none. */
export const isEmptied = (edits: Pick<PdfTextEdits, 'texts'>, page: number, box: TextBox) =>
  edits.texts.get(textEditKey(page, box))?.length === 0;
