// Edited text boxes written into a file (docs/specs/035-pdf-documents/editing-text.md "In the file"; saving.md
// "Addition or rewrite"): a rewrite. The reader lays each box out against its fragments' own fonts and changes its
// page as it does to draw it (text-edits.ts), then regenerates each edited page's content and writes the file whole.
// The browser, the room and the command line run this with the same pinned binary, so one box bakes to the same
// bytes in each. What Reviewing added is appended to the result afterwards, by the bake.
import type { PageName } from '../page-name';
import { PageName as PageNames } from '../page-name';
import { TextBoxEntry } from '../text-box-entry';
import { ReaderFile, type Pdfium } from './reader-file';
import { applyTextEdits, layTextEdit, type HeldTextEdit } from './text-edits';

/** A text box's edit as the live changes hold it, on its page. */
export type TextBoxEdited = { readonly page: PageName; readonly edit: TextBoxEntry };

/** The file with the boxes written in; `count` the boxes written, `lost` those whose page or fragments it lacks. */
export type TextRewritten = {
  readonly bytes: Uint8Array<ArrayBuffer>;
  readonly count: number;
  readonly lost: number;
};

/** How a runtime writes edited boxes into a file: null where the reader does not open the file. */
export type TextRewrite = (
  stored: Uint8Array<ArrayBuffer>,
  edits: readonly TextBoxEdited[],
  password: string | null,
) => Promise<TextRewritten | null>;

/** The file as the reader holds it, written whole. */
function written(file: ReaderFile): Uint8Array<ArrayBuffer> {
  const { p } = file;
  const writer = p.PDFiumExt_OpenFileWriter();
  try {
    if (!p.PDFiumExt_SaveAsCopy(file.doc, writer))
      throw new Error('the reader did not write the file');
    const size = p.PDFiumExt_GetFileWriterSize(writer);
    const buffer = file.alloc(size);
    try {
      p.PDFiumExt_GetFileWriterData(writer, buffer, size);
      return file.heap.slice(buffer, buffer + size);
    } finally {
      file.free(buffer);
    }
  } finally {
    p.PDFiumExt_CloseFileWriter(writer);
  }
}

/** The edited boxes written into `stored` by the reader `pdfium`; null where it does not open the file. */
export function rewriteTextBoxes(
  pdfium: Pdfium,
  stored: Uint8Array<ArrayBuffer>,
  edits: readonly TextBoxEdited[],
  password: string | null,
): TextRewritten | null {
  const file = new ReaderFile(pdfium);
  try {
    if (!file.load(stored, password ?? '')) return null;
    file.count = pdfium.FPDF_GetPageCount(file.doc);
    const indexOf = new Map<PageName, number>();
    for (let index = 0; index < file.count; index += 1)
      indexOf.set(
        PageNames.ofObject(pdfium.EPDFDoc_GetPageObjectNumberByIndex(file.doc, index)),
        index,
      );
    // Every box is laid out on its page as the file has it, before any page changes.
    const held = new Map<number, HeldTextEdit[]>();
    let lost = 0;
    for (const { page, edit } of edits) {
      const index = indexOf.get(page);
      const laid =
        index === undefined
          ? null
          : layTextEdit(file, {
              page: index,
              lines: TextBoxEntry.lines(edit),
              text: TextBoxEntry.text(edit),
            });
      if (index === undefined || !laid) {
        lost += 1;
        continue;
      }
      const list = held.get(index);
      if (list) list.push(laid.held);
      else held.set(index, [laid.held]);
    }
    const count = edits.length - lost;
    if (count === 0) return { bytes: stored, count, lost };
    file.textEdits = held;
    for (const index of [...held.keys()].sort((a, b) => a - b))
      file.withPage(index, (page) => {
        applyTextEdits(file, index, page);
        if (!pdfium.FPDFPage_GenerateContent(page))
          throw new Error('the reader did not regenerate the page');
      });
    return { bytes: written(file), count, lost };
  } finally {
    file.close();
  }
}

/** How a runtime starts the reader: once, and only for a bake that holds an edited box. */
export type ReaderLoad = () => Promise<Pdfium>;

/** How a runtime that holds a started reader, or can start one, writes edited boxes. */
export const textRewriteBy =
  (pdfium: Pdfium | ReaderLoad): TextRewrite =>
  async (stored, edits, password) =>
    rewriteTextBoxes(
      typeof pdfium === 'function' ? await pdfium() : pdfium,
      stored,
      edits,
      password,
    );
