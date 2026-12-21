// The caret's text box as a format reads and changes it (docs/specs/035-pdf-documents/editing-text.md "Formatting"):
// a character format reads the selection, or the character before the caret, and changes the selected characters, or
// the whole box with none selected; a box format always changes the whole box. Each change is one restyle of the box,
// its words and its format together. Shared by the toolbar and the menus (usePdfTextFormat.ts) and the Spacing panel
// (usePdfTextSpacing.ts).
import {
  BoxFormat,
  BoxText,
  type BoxFormatPatch,
  type BoxRun,
  type RunFormatPatch,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import type { PdfTextCaretAt } from './pdf-text-caret-store';
import { type PdfTextEdits } from './usePdfTextEdits';
import { textEditKey } from './pdf-text-edit-changes';

export type PdfCaretFormat = {
  /** The box's words as they stand, typed or as read. */
  readonly words: BoxText;
  /** The box's own format; undefined where it changes nothing measured. */
  readonly format: BoxFormat | undefined;
  /** The runs a character format reads: the selection's, or the one before the caret. */
  readonly runs: readonly BoxRun[];
  /** The runs a character format changes: the selection's, or the whole box's with none selected. */
  readonly changed: readonly BoxRun[];
  /** The one value every run read holds, or null where two differ or none is read. */
  readonly common: <T>(of: (run: BoxRun) => T) => T | null;
  /** The selected characters, or the whole box with none selected, given the patch, or each run its own. */
  readonly setRuns: (patch: RunFormatPatch | ((run: BoxRun) => RunFormatPatch)) => void;
  /** The whole box given the patch. */
  readonly setBox: (patch: BoxFormatPatch) => void;
};

function told(at: PdfTextCaretAt, fields: readonly string[]) {
  track('Pdf', 'Changed', 'Text.Formatted');
  debugLog(`[pdf] text-format page=${at.page + 1} fields=${fields.join(',')}`);
}

/** What a format of the caret's box reads and changes. */
export function caretFormat(edits: PdfTextEdits, at: PdfTextCaretAt): PdfCaretFormat {
  const key = textEditKey(at.page, at.box);
  const words = edits.texts.get(key) ?? at.box.runs;
  const format = edits.formats.get(key);
  const selected = at.start < at.end;
  const before = BoxText.runAt(words, at.start);
  const runs = selected ? BoxText.between(words, at.start, at.end) : before ? [before] : [];
  const from = selected ? at.start : 0;
  const to = selected ? at.end : BoxText.plain(words).length;
  const changed = BoxText.between(words, from, to);
  return {
    words,
    format,
    runs,
    changed,
    common: (of) => {
      const values = runs.map(of);
      return values.length > 0 && values.every((value) => value === values[0]) ? values[0]! : null;
    },
    setRuns: (patch) => {
      const patches = typeof patch === 'function' ? changed.map(patch) : [patch];
      told(at, [...new Set(patches.flatMap((each) => Object.keys(each)))]);
      edits.restyle(at.page, at.box, BoxText.format(words, from, to, patch), format);
    },
    setBox: (patch) => {
      told(at, Object.keys(patch));
      edits.restyle(at.page, at.box, words, BoxFormat.patch(format, patch));
    },
  };
}
