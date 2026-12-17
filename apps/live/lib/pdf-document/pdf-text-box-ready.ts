// A text box made ready to change (docs/specs/035-pdf-documents/editing-text.md "Missing glyphs", "Boxes as objects"):
// a box of Type 3 text not yet changed asks "Replace this text's font?" first, whether it is opened, moved, resized or
// turned; Replace sets all its words in the person's Default font as the box's edit, Cancel leaves it as written. Each
// answer is logged and a replacement counted.
import type { BoxText, TextBox, TextBoxLaidOut } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { readUserPreferences } from '@/lib/user-preferences';
import { pdfDefaultFont } from './pdf-default-font';
import { asksType3, pdfType3Question, replacedIn } from './pdf-type3-replace';
import { type PdfTextEdits } from './usePdfTextEdits';
import { textEditKey } from './pdf-text-edit-changes';

type Confirm = (question: ReturnType<typeof pdfType3Question>) => Promise<boolean>;

/**
 * The words a box is changed from: `current` as they stand, or all set in the Default font once Replace is chosen; null
 * where Cancel leaves the box as written.
 */
export async function wordsToChange(
  confirm: Confirm,
  edits: Pick<PdfTextEdits, 'texts' | 'edit'>,
  page: number,
  box: TextBox,
  laid: TextBoxLaidOut,
  current: BoxText,
): Promise<BoxText | null> {
  if (!asksType3(laid, edits.texts.has(textEditKey(page, box)))) return current;
  const family = pdfDefaultFont(readUserPreferences());
  const replace = await confirm(pdfType3Question(family));
  debugLog(`[pdf] text-replace page=${page + 1} answer=${replace ? 'replace' : 'cancel'}`);
  if (!replace) return null;
  const words = replacedIn(current, family);
  edits.edit(page, box, words);
  track('Pdf', 'Changed', 'Text.Replaced');
  return words;
}
