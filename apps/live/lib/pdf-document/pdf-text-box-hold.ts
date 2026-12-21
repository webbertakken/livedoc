// A text box held by the person typing in it (docs/specs/035-pdf-documents/editing-text.md "Together"): from the
// caret's placing in it, each key there starting the hold again, until the caret leaves or PDF_TEXT_BOX_HOLD_MS
// passes without a key. Said as presence by the box's page name and its name on that page. Pure.
import { ObjectName, type TextBox } from '@livedoc/pdf-documents';
import type { PdfTextCaretAt } from './pdf-text-caret-store';

/** (default) How long a box stays held after its last key, in ms. Safe range: 2,000 to 30,000. */
export const PDF_TEXT_BOX_HOLD_MS = 5_000;

/** A box held: its page's name, and its name on that page. */
export type PdfBoxHeld = { readonly page: string; readonly name: string };

/** A box's name on its page, as presence says it: its first fragment's `o:<n>`, or an added box's own name. */
export const textBoxWireName = (box: Pick<TextBox, 'fragments' | 'added'>): string =>
  box.added ? box.added.name : ObjectName.of(box.fragments[0]!);

/** The box this person holds at `now`: the caret's, keyed at `keyedAt`, while the hold lasts; null otherwise. */
export function boxHeldOf(
  at: Pick<PdfTextCaretAt, 'page' | 'box'> | null,
  keyedAt: number | null,
  now: number,
  pages: readonly { readonly name: string }[] | null,
): PdfBoxHeld | null {
  if (!at || keyedAt === null || now - keyedAt >= PDF_TEXT_BOX_HOLD_MS) return null;
  const page = pages?.[at.page]?.name;
  return page ? { page, name: textBoxWireName(at.box) } : null;
}
