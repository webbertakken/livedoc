// What Find and replace says once it has replaced (docs/specs/035-pdf-documents/editing-text.md "Find and replace"):
// how many matches it replaced and what it skipped, then, once, the faces its replacements needed. Pure: words only.
import { PDF_REPLACE_ALL_MAX } from '@livedoc/pdf-documents';
import { PDF_FONT_NOTICE_NONE } from './usePdfFontNotice';
import type { PdfReplaceFaces, PdfReplaceSkipped } from './pdf-replace';

const many = (count: number, one: string, more: string) =>
  `${count.toLocaleString('en-GB')} ${count === 1 ? one : more}`;

/** A text box that would pass its limit: Replace's word for the one it left. */
export const PDF_REPLACE_FULL = 'This text box would be too full. Nothing was replaced.';

/** More matches than one Replace all makes (editing-text.md "Limits"). */
export const PDF_REPLACE_TOO_MANY = `More than ${PDF_REPLACE_ALL_MAX.toLocaleString('en-GB')} matches. Narrow the search to replace them.`;

/** The words of a Replace all once written, or with nothing to replace. */
export function pdfReplacedMessage(count: number, skipped: PdfReplaceSkipped): string {
  const said = [
    count === 0 ? 'No matches to replace.' : `Replaced ${many(count, 'match', 'matches')}.`,
  ];
  const { scans, pictures, unreadable, full } = skipped;
  if (scans > 0) said.push(`${many(scans, 'scanned page was', 'scanned pages were')} skipped.`);
  if (pictures > 0)
    said.push(
      `${many(pictures, 'text box drawn as pictures was', 'text boxes drawn as pictures were')} skipped.`,
    );
  if (unreadable > 0)
    said.push(
      `${many(unreadable, 'text box that can’t be edited as text was', 'text boxes that can’t be edited as text were')} skipped.`,
    );
  if (full > 0)
    said.push(
      `${many(full, 'text box would be too full and was', 'text boxes would be too full and were')} skipped.`,
    );
  return said.join(' ');
}

/** The notices of the faces replacements need, each once; none where they need none. */
export function pdfReplaceFacesNotices({
  replacements,
  families,
  none,
}: PdfReplaceFaces): string[] {
  const notices: string[] = [];
  if (families.length > 0)
    notices.push(
      `${many(replacements, 'replacement uses', 'replacements use')} ${families.join(' and ')}.`,
    );
  if (none) notices.push(PDF_FONT_NOTICE_NONE);
  return notices;
}
