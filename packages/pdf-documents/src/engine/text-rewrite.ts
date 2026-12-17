// Edited text boxes written into a file (docs/specs/035-pdf-documents/editing-text.md "In the file"; saving.md
// "Addition or rewrite"): a rewrite. The reader lays each box out against its fragments' own fonts and changes its
// page as it does to draw it (text-edits.ts), then regenerates each edited page's content and writes the file whole.
// The browser, the room and the command line run this with the same pinned binary, so one box bakes to the same
// bytes in each. A character a box's own fonts lack is set in a face of its chain ("Missing glyphs"), every face read
// before any box is laid out, and each face used written once, cut to the glyphs every box uses of it. What Reviewing
// added is appended to the result afterwards, by the bake.
import type { PageName } from '../page-name';
import { PageName as PageNames } from '../page-name';
import { PageTextEntry } from '../text-box-entry';
import type { PdfEngineLog, TextBoxEdit } from '../engine-contract';
import { BoxFaceRack } from './box-face-rack';
import { ReaderFile, type Pdfium } from './reader-file';
import { applyTextEdits, type HeldTextEdit } from './drawn-text-edits';
import { boxFaceNeeds, layTextEdit } from './text-edits';
import type { MarkFaceSource } from './typesetter';

/** A text box's edit as the live changes hold it, on its page. */
export type TextBoxEdited = { readonly page: PageName; readonly edit: PageTextEntry };

/**
 * The file with the boxes written in; `count` the boxes written, `lost` those whose page or fragments it lacks, and
 * `faces` the face files set in it in place of the file's fonts. Or the face a box needs that did not load.
 */
export type TextRewritten =
  | {
      readonly bytes: Uint8Array<ArrayBuffer>;
      readonly count: number;
      readonly lost: number;
      readonly faces: readonly string[];
    }
  | { readonly faceFailed: string };

/** What a rewrite reads besides the file: its password, the faces' files, and where it logs. */
export type TextRewriteOptions = {
  readonly password: string | null;
  readonly faces: MarkFaceSource | null;
  readonly log?: PdfEngineLog;
};

/** How a runtime writes edited boxes into a file: null where the reader does not open the file. */
export type TextRewrite = (
  stored: Uint8Array<ArrayBuffer>,
  edits: readonly TextBoxEdited[],
  options: TextRewriteOptions,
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
export async function rewriteTextBoxes(
  pdfium: Pdfium,
  stored: Uint8Array<ArrayBuffer>,
  edits: readonly TextBoxEdited[],
  { password, faces, log }: TextRewriteOptions,
): Promise<TextRewritten | null> {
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
    const placed = edits.map(({ page, edit }) => {
      const index = indexOf.get(page);
      return index === undefined ? null : PageTextEntry.edit(index, edit);
    });
    const onPages = placed.filter((edit): edit is TextBoxEdit => edit !== null);
    // Every face the boxes ask for is read before any is laid out, so each face is cut once, to every box's glyphs.
    const rack = new BoxFaceRack(faces, log);
    let needs = boxFaceNeeds(file, onPages, rack);
    while (needs.wanted.size > 0) {
      await rack.load(needs.wanted);
      needs = boxFaceNeeds(file, onPages, rack);
    }
    const [failed] = rack.failed;
    if (failed) return { faceFailed: failed };
    const supply = { rack, used: needs.used };
    // Every box is laid out on its page as the file has it, before any page changes.
    const held = new Map<number, HeldTextEdit[]>();
    let lost = 0;
    for (const edit of placed) {
      const laid = edit ? layTextEdit(file, edit, supply) : null;
      if (!edit || !laid) {
        lost += 1;
        continue;
      }
      const list = held.get(edit.page);
      if (list) list.push(laid.held);
      else held.set(edit.page, [laid.held]);
    }
    const count = edits.length - lost;
    if (count === 0) return { bytes: stored, count, lost, faces: [] };
    file.textEdits = held;
    for (const index of [...held.keys()].sort((a, b) => a - b))
      file.withPage(index, (page) => {
        applyTextEdits(file, index, page);
        if (!pdfium.FPDFPage_GenerateContent(page))
          throw new Error('the reader did not regenerate the page');
      });
    const used = [...file.boxFonts].flatMap(([face, font]) => (font ? [face] : [])).sort();
    return { bytes: written(file), count, lost, faces: used };
  } finally {
    file.close();
  }
}

/** How a runtime starts the reader: once, and only for a bake that holds an edited box. */
export type ReaderLoad = () => Promise<Pdfium>;

/** How a runtime that holds a started reader, or can start one, writes edited boxes. */
export const textRewriteBy =
  (pdfium: Pdfium | ReaderLoad): TextRewrite =>
  async (stored, edits, options) =>
    rewriteTextBoxes(
      typeof pdfium === 'function' ? await pdfium() : pdfium,
      stored,
      edits,
      options,
    );
