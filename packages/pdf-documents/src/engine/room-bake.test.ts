// signing.md "The signed file is checked by the room": the room bakes the live changes as the browser does, the same
// deterministic bake, byte for byte, over every mark kind, a drawn signature, typed words in a chosen font and in
// another script, a comment thread, a filled field and a picture field; it bakes no protected file, nor a form that
// calculates or formats the values filled.
import { beforeAll, describe, expect, it } from 'vitest';
import type { BlobKey } from '@livedoc/document';
import type { PdfEngine } from '../engine-contract';
import { PdfLiveChanges } from '../live-changes';
import { Mark, MARK_KINDS, type MarkKind } from '../mark';
import { PageName } from '../page-name';
import { PdfChange, PdfChangeset } from '../pdf-change';
import { PdfThreads } from '../threads';
import {
  fieldsPdf,
  markFaceFiles,
  picturePdf,
  pngOf,
  protectedPdf,
  readerWasm,
  scriptedPdf,
  textPdf,
} from '../testing/fixtures';
import { TextBoxEntry } from '../text-box-entry';
import { createPdfEngine } from './index';
import { nodeReader } from './node-reader';
import { MARK_FACE_HASHES, pdfPageCount, roomBake, roomFaces } from './room-bake';

let engine: PdfEngine;
beforeAll(async () => {
  engine = await createPdfEngine({ wasm: readerWasm(), faces: markFaceFiles });
});

const at = Date.UTC(2026, 11, 4);
const SIGNATURE_KEY = 'c'.repeat(64) as BlobKey;
const PHOTO_KEY = 'e'.repeat(64) as BlobKey;
const PINNED_KEY = 'f'.repeat(64) as BlobKey;
const pictures = new Map<string, Uint8Array>([
  [SIGNATURE_KEY, pngOf(8, 4, [20, 20, 120, 255])],
  [PHOTO_KEY, pngOf(4, 2, [255, 0, 0, 255])],
  [PINNED_KEY, new TextEncoder().encode('notes')],
]);

/** One mark of `kind` on `page`, each drawn where the others are not. */
function markOf(kind: MarkKind, page: PageName, n: number): Mark | null {
  const base = {
    id: `m-${kind}`,
    page,
    colour: '#d93025',
    opacity: 1,
    author: 'Ada',
    createdAt: at,
  };
  const y = 720 - n * 40;
  const rect = [72, y - 30, 220, y] as const;
  switch (kind) {
    case 'highlight':
    case 'underline':
    case 'strikeout':
    case 'squiggly':
      return Mark.ofText(kind, {
        ...base,
        quads: [[72, y, 180, y, 72, y - 12, 180, y - 12]],
        text: 'quick',
      });
    case 'drawing':
      return Mark.drawing({ ...base, strokes: [[72, y, 120, y - 20, 160, y]], width: 2 });
    case 'line':
    case 'arrow':
      return Mark.line(kind, { ...base, line: [72, y, 220, y - 20], width: 2 });
    case 'rectangle':
    case 'ellipse':
      return Mark.shape(kind, { ...base, rect, width: 2, fill: '#fdf1a9', turn: 15 });
    case 'area':
      return Mark.area({ ...base, rect });
    case 'polygon':
    case 'cloud':
    case 'polyline':
      return Mark.poly(kind, { ...base, corners: [72, y, 140, y - 30, 220, y], width: 2 });
    case 'text':
      return Mark.text({
        ...base,
        rect,
        words: 'Set in Lora, and 日本語',
        size: 12,
        font: 'lora',
      });
    case 'callout':
      return Mark.callout({
        ...base,
        rect,
        words: 'مرحبا بالعالم',
        size: 12,
        callout: [300, y, 260, y - 10, 220, y - 15],
      });
    case 'stamp':
      return Mark.stamp({ ...base, rect, stamp: 'approved', lines: ['APPROVED'] });
    case 'note':
      return Mark.note({ ...base, rect: [300, y - 20, 320, y] });
    case 'insert':
      return Mark.insert({ ...base, rect: [300, y - 20, 310, y], text: 'inserted' });
    case 'pinned':
      return Mark.pinned({
        ...base,
        rect: [300, y - 20, 320, y],
        file: { key: PINNED_KEY, name: 'notes.txt', size: 5, type: 'text/plain' },
      });
    case 'redaction':
      return Mark.redaction({
        ...base,
        quads: [Mark.quadOf([300, y - 20, 400, y])],
        text: 'quick',
        fill: '#000000',
        overlay: { words: 'Exemption 6', size: 10, colour: '#ffffff', repeat: true, align: 'left' },
      });
  }
}

/** The live changes over `stored`, made by `make` with the stored file's first page's name. */
async function changesOver(stored: Uint8Array<ArrayBuffer>, make: (page: PageName) => PdfChange[]) {
  const opened = await engine.open(stored);
  if (!opened.ok) throw new Error('the fixture did not open');
  const doc = PdfLiveChanges.load();
  const made = PdfChangeset.apply(doc, make(opened.pages[0]!.name));
  if (!made.ok) throw new Error(made.refusal);
  return doc;
}

const roomOf = (stored: Uint8Array<ArrayBuffer>, liveChanges: Uint8Array) =>
  roomBake({ stored, liveChanges, pictures, faces: markFaceFiles, reader: nodeReader });

describe('the room’s faces', () => {
  it('reads a face LiveDoc ships by its key, and refuses one it does not ship or that is not stored', async () => {
    const file = 'lora/files/lora-latin-400-normal.woff';
    const bytes = await markFaceFiles(file);
    const keys: string[] = [];
    const faces = roomFaces(async (key) => {
      keys.push(key);
      return key === MARK_FACE_HASHES[file] ? bytes : null;
    });
    expect(await faces(file)).toBe(bytes);
    expect(keys).toEqual([MARK_FACE_HASHES[file]]);
    // Shipped but not stored: asked for, and refused.
    await expect(faces('lora/files/lora-latin-ext-400-normal.woff')).rejects.toThrow('not among');
    // Not shipped: never asked for.
    await expect(faces('lora/files/lora-greek-400-normal.woff')).rejects.toThrow('not among');
    await expect(faces('../../secret.woff')).rejects.toThrow('not among');
    expect(keys).toHaveLength(2);
  });
});

describe('the room’s bake', () => {
  it('is the browser’s, byte for byte, over every mark kind, a drawn signature and a comment thread', async () => {
    const stored = await textPdf(1);
    const doc = await changesOver(stored, (page) => [
      ...MARK_KINDS.map((kind, n) => PdfChange.addMark(markOf(kind, page, n)!)),
      PdfChange.addMark(
        Mark.stamp({
          id: 'signed',
          page,
          colour: '#000000',
          opacity: 1,
          author: 'Ada',
          createdAt: at,
          rect: [320, 80, 500, 140],
          stamp: 'custom-0b7c3c2e-5a8f-4f21-9a43-1f2d3e4c5b6a',
          lines: ['Signature'],
          signing: 'signature',
          picture: { key: SIGNATURE_KEY, type: 'png', width: 8, height: 4 },
        })!,
      ),
    ]);
    const ada = { key: 'k-ada', name: 'Ada', colour: '#112233' };
    PdfThreads.begin(doc, 'm-highlight', { id: 'c1', text: 'Why?', at, author: ada }, null);
    const update = PdfLiveChanges.encode(doc);
    const browser = await engine.bake(update, pictures);
    const room = await roomOf(stored, update);
    if (!browser.ok || !room.ok)
      throw new Error(
        `a bake was refused: ${JSON.stringify([browser, room].map((b) => (b.ok ? 'ok' : b.refusal)))}`,
      );
    expect(browser.kind).toBe('addition');
    expect(Buffer.from(room.bytes).equals(Buffer.from(browser.bytes))).toBe(true);
  });

  it('is the browser’s over a filled field and a picture field', async () => {
    for (const [stored, value] of [
      [fieldsPdf(), { field: 'name', value: 'Grace', by: 'Ada', at }],
      [
        picturePdf(),
        {
          field: 'photo',
          value: '',
          by: 'Ada',
          at,
          picture: { key: PHOTO_KEY, type: 'png' as const, width: 4, height: 2 },
        },
      ],
    ] as const) {
      const doc = await changesOver(stored, () => [PdfChange.fill(value)]);
      const update = PdfLiveChanges.encode(doc);
      const browser = await engine.bake(update, pictures);
      const room = await roomOf(stored, update);
      if (!browser.ok || !room.ok)
        throw new Error(
          `a bake was refused: ${JSON.stringify([browser, room].map((b) => (b.ok ? 'ok' : b.refusal)))}`,
        );
      expect(Buffer.from(room.bytes).equals(Buffer.from(browser.bytes))).toBe(true);
    }
  });

  // editing-text.md "In the file": an edited box is written by the reader's own binary, the same bytes in the browser,
  // the room and the command line; a runtime without the reader refuses the bake by name.
  it('is the browser’s over an edited text box, rewritten, with a mark appended to it', async () => {
    const stored = await textPdf(2);
    await engine.open(stored);
    const box = (await engine.pageTextBoxes(0))!.boxes[0]!;
    const doc = await changesOver(stored, (page) => [
      PdfChange.editTextBox(
        page,
        TextBoxEntry.of(box.lines, [
          { text: 'The room writes what was typed.', look: box.fragments[0]! },
        ]),
      ),
      PdfChange.addMark(markOf('highlight', page, 0)!),
    ]);
    const update = PdfLiveChanges.encode(doc);
    const browser = await engine.bake(update, pictures);
    const room = await roomOf(stored, update);
    if (!browser.ok || !room.ok)
      throw new Error(
        `a bake was refused: ${JSON.stringify([browser, room].map((b) => (b.ok ? 'ok' : b.refusal)))}`,
      );
    expect(browser.kind).toBe('rewrite');
    expect(Buffer.from(room.bytes).equals(Buffer.from(browser.bytes))).toBe(true);
    await engine.open(browser.bytes);
    expect((await engine.pageText(0))!.text).toContain('The room writes what was typed.');
    const without = await roomBake({ stored, liveChanges: update, pictures, faces: markFaceFiles });
    expect(without).toEqual({ ok: false, refusal: 'rewrite-unavailable' });
  });

  it('is the stored file itself where there are no live changes', async () => {
    const stored = await textPdf(1);
    expect(await roomOf(stored, PdfLiveChanges.encode(PdfLiveChanges.load()))).toEqual({
      ok: true,
      bytes: stored,
    });
  });

  it('is refused for a protected file, a form that reckons the values filled, and what is no update', async () => {
    const locked = await protectedPdf({ userPassword: 'open sesame' });
    const empty = PdfLiveChanges.encode(PdfLiveChanges.load());
    expect(await roomOf(locked, empty)).toEqual({ ok: false, refusal: 'protected' });
    const scripted = scriptedPdf();
    const doc = await changesOver(scripted, () => [
      PdfChange.fill({ field: 'price', value: '12', by: 'Ada', at }),
    ]);
    expect(await roomOf(scripted, PdfLiveChanges.encode(doc))).toEqual({
      ok: false,
      refusal: 'calculated',
    });
    expect(await roomOf(scripted, new Uint8Array([1, 2, 3]))).toEqual({
      ok: false,
      refusal: 'unreadable',
    });
  });

  it('bakes a form that reckons where no value is filled, and refuses where a face is missing', async () => {
    const scripted = scriptedPdf();
    const doc = await changesOver(scripted, (page) => [
      PdfChange.addMark(markOf('note', page, 0)!),
    ]);
    expect(await roomOf(scripted, PdfLiveChanges.encode(doc))).toMatchObject({ ok: true });
    const stored = await textPdf(1);
    const typed = await changesOver(stored, (page) => [
      PdfChange.addMark(markOf('text', page, 0)!),
    ]);
    const faceless = await roomBake({
      stored,
      liveChanges: PdfLiveChanges.encode(typed),
      pictures,
      faces: null,
    });
    expect(faceless).toEqual({ ok: false, refusal: 'faces-unavailable' });
  });
});

// files-print-and-sync.md "Repository sync": a file folded back names its pages to the room.
describe('pdfPageCount', () => {
  it('counts a file’s pages, and answers null for bytes that are no PDF', async () => {
    expect(await pdfPageCount(await textPdf(3))).toBe(3);
    expect(await pdfPageCount(new TextEncoder().encode('not a PDF'))).toBeNull();
  });
});
