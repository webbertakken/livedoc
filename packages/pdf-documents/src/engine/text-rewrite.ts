// Edited text boxes written into a file (docs/specs/035-pdf-documents/editing-text.md "In the file"; saving.md
// "Addition or rewrite"): a rewrite. The reader lays each box out against its fragments' own fonts and changes its
// page as it does to draw it (text-edits.ts), then regenerates each edited page's content and writes the file whole.
// The browser, the room and the command line run this with the same pinned binary, so one box bakes to the same
// bytes in each. A character a box's own fonts lack is set in a face of its chain ("Missing glyphs"), every face read
// before any box is laid out, and each face used written once, cut to the glyphs every box uses of it. What Reviewing
// added is appended to the result afterwards, by the bake.
import { BoxLayout } from '../box-layout';
import {
  PDF_EDIT_GUARD_SCALE,
  PdfEditGuard,
  type GuardedBox,
  type GuardFailure,
} from '../edit-guard';
import type { PageName } from '../page-name';
import { PageTextEntry } from '../text-box-entry';
import type { PageBitmap, PdfEngineLog, TextBoxEdit, TextBoxLaidOut } from '../engine-contract';
import { BoxFaceRack } from './box-face-rack';
import { ReaderFile, type Pdfium } from './reader-file';
import type { HeldTextEdit } from './drawn-text-edits';
import { applyPageEdits, heldObjectEdits } from './drawn-object-edits';
import type { AddedPictureEdited, AddedShapeEdited, ObjectEdited } from '../live-changes';
import { ObjectName } from '../text-box-entry';
import type { AddedObjectEdit, ObjectEdit } from '../page-objects';
import { boxFaceNeeds, layTextEdit } from './text-edits';
import { drawPage } from './draw-page';
import { readPageText } from './read-text';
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
      /** The pictures and shapes placed or deleted (objects.md "In the file"), and those whose page is gone. */
      readonly objects?: { readonly count: number; readonly lost: number };
    }
  | { readonly faceFailed: string }
  /** A page that failed a guard (editing-text.md "Guards"): its number from 1, and which guard. */
  | { readonly guardFailed: GuardFailure & { readonly page: number } };

/** What a rewrite reads besides the file: its password, the faces' files, and where it logs. */
export type TextRewriteOptions = {
  readonly password: string | null;
  readonly faces: MarkFaceSource | null;
  readonly log?: PdfEngineLog;
  /** The pictures and shapes placed or deleted (objects.md "In the file"), written with the boxes. */
  readonly objects?: readonly ObjectEdited[];
  /** The pictures added (objects.md "Pictures"), drawn above each page's own content. */
  readonly added?: readonly (AddedPictureEdited | AddedShapeEdited)[];
  /** The bytes of the pictures the objects and the pictures added name, by key. */
  readonly pictures?: ReadonlyMap<string, Uint8Array>;
  /** The inserted pages' names by their object numbers (organising-pages.md "In the file"); none where none is. */
  readonly names?: ReadonlyMap<number, PageName>;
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

/** A box as the guards judge it: its new lines' bounds, at its angle, and the characters it draws. */
function guardedOf({ layout, shape }: TextBoxLaidOut, drawn: HeldTextEdit): GuardedBox {
  return {
    ...BoxLayout.bounds(layout, shape),
    angle: layout.angle,
    text: drawn.runs.map((run) => run.text).join(''),
  };
}

/**
 * The guards over the written file (editing-text.md "Guards"): each page regenerated, drawn again from what was
 * written, differs from its picture before only within its boxes' new lines, and reads back every character they
 * draw. The first page failing either is answered; none, null. Each failure is logged.
 */
export function guardWritten(
  pdfium: Pdfium,
  bytes: Uint8Array<ArrayBuffer>,
  password: string | null,
  before: ReadonlyMap<number, PageBitmap | null>,
  guarded: ReadonlyMap<number, readonly GuardedBox[]>,
  log: PdfEngineLog | undefined,
): (GuardFailure & { page: number }) | null {
  const check = new ReaderFile(pdfium);
  try {
    if (!check.load(bytes, password ?? '')) return failure(0, 'pixels', 1, log);
    check.count = pdfium.FPDF_GetPageCount(check.doc);
    for (const [index, drawn] of before) {
      const boxes = guarded.get(index) ?? [];
      const after = drawPage(check, index, PDF_EDIT_GUARD_SCALE);
      const share = drawn && after ? PdfEditGuard.differing(drawn, after, boxes) : 1;
      if (PdfEditGuard.fails(share)) return failure(index, 'pixels', share, log);
      const text = readPageText(check, index);
      if (!text || !PdfEditGuard.readsBack(text, boxes)) return failure(index, 'readback', 0, log);
    }
    return null;
  } finally {
    check.close();
  }
}

function failure(
  index: number,
  reason: GuardFailure['reason'],
  share: number,
  log: PdfEngineLog | undefined,
): GuardFailure & { page: number } {
  log?.(`[pdf] edit-guard failed reason=${reason} share=${Number(share.toFixed(6))}`);
  return { page: index + 1, reason, share };
}

/** The edited boxes written into `stored` by the reader `pdfium`; null where it does not open the file. */
export async function rewriteTextBoxes(
  pdfium: Pdfium,
  stored: Uint8Array<ArrayBuffer>,
  edits: readonly TextBoxEdited[],
  {
    password,
    faces,
    log,
    objects = [],
    added = [],
    pictures = new Map(),
    names = new Map(),
  }: TextRewriteOptions,
): Promise<TextRewritten | null> {
  const file = new ReaderFile(pdfium);
  try {
    if (!file.load(stored, password ?? '')) return null;
    file.count = pdfium.FPDF_GetPageCount(file.doc);
    file.names = names;
    const indexOf = new Map<PageName, number>();
    for (let index = 0; index < file.count; index += 1) indexOf.set(file.pageName(index), index);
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
    const guarded = new Map<number, GuardedBox[]>();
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
      const box = guardedOf(laid.laidOut, laid.held);
      const boxes = guarded.get(edit.page);
      if (boxes) boxes.push(box);
      else guarded.set(edit.page, [box]);
    }
    const count = edits.length - lost;
    const objectsPlaced = objects.flatMap(({ page, object, ...edit }): ObjectEdit[] => {
      const index = indexOf.get(page);
      return index === undefined
        ? []
        : [{ ...edit, page: index, object: ObjectName.index(object) }];
    });
    const addedPlaced = added.flatMap((each): AddedObjectEdit[] => {
      const index = indexOf.get(each.page);
      return index === undefined ? [] : [{ ...each, page: index }];
    });
    const objectsLost = objects.length + added.length - objectsPlaced.length - addedPlaced.length;
    const objectCount = objectsPlaced.length + addedPlaced.length;
    if (objects.length + added.length > 0)
      log?.(`[pdf] object-edit count=${objectCount} lost=${objectsLost}`);
    const objectsWritten =
      objects.length + added.length > 0
        ? { objects: { count: objectCount, lost: objectsLost } }
        : {};
    if (count === 0 && objectCount === 0)
      return { bytes: stored, count, lost, faces: [], ...objectsWritten };
    file.textEdits = held;
    file.objectEdits = heldObjectEdits(objectsPlaced);
    file.addedObjects = heldObjectEdits(addedPlaced);
    file.objectPictures = pictures;
    const pages = [
      ...new Set([...held.keys(), ...file.objectEdits.keys(), ...file.addedObjects.keys()]),
    ].sort((a, b) => a - b);
    // editing-text.md "Guards": each page as the engine draws it with its edits, before its regeneration.
    const before = new Map(
      pages.map((index) => [index, drawPage(file, index, PDF_EDIT_GUARD_SCALE)]),
    );
    for (const index of pages)
      file.withPage(index, (page) => {
        const placed = applyPageEdits(file, index, page);
        const boxes = guarded.get(index) ?? [];
        for (const bounds of placed) boxes.push({ ...bounds, text: '' });
        if (placed.length > 0) guarded.set(index, boxes);
        if (!pdfium.FPDFPage_GenerateContent(page))
          throw new Error('the reader did not regenerate the page');
      });
    const used = [...file.boxFonts].flatMap(([face, font]) => (font ? [face] : [])).sort();
    const bytes = written(file);
    const guard = guardWritten(pdfium, bytes, password, before, guarded, log);
    if (guard) return { guardFailed: guard };
    return {
      bytes,
      count,
      lost,
      faces: used,
      ...objectsWritten,
    };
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
