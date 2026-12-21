// document-tools.md "An embedded file in the file": the stored file's named by their places as the reader counts them;
// a rename or description set on the file specification, its stream untouched; a file added or deleted writing the
// tree anew, sorted by key; written as an addition.
import { blobKeyOf } from '@livedoc/document';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AddedEmbeddedFile } from '../embedded-file-entry';
import type { PdfEngine } from '../engine-contract';
import { PdfLiveChanges } from '../live-changes';
import { PdfChange } from '../pdf-change';
import {
  embeddedFilesPdf,
  markFaceFiles,
  rawPdf,
  readerWasm,
  stream,
  textPdf,
} from '../testing/fixtures';
import { createPdfEngine } from './index';

let engine: PdfEngine;
const logged: string[] = [];

beforeAll(async () => {
  engine = await createPdfEngine({
    wasm: readerWasm(),
    faces: markFaceFiles,
    log: (line) => logged.push(line),
  });
});

afterAll(() => engine.close());

const PAGE = '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << >> >>';

/** A tree of two leaves under Kids, the second's file specification written directly in its node. */
const kidsPdf = (): Uint8Array<ArrayBuffer> =>
  rawPdf([
    '<< /Type /Catalog /Pages 2 0 R /Names << /EmbeddedFiles << /Kids [4 0 R 5 0 R] >> >> >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    PAGE,
    '<< /Limits [(a.txt) (a.txt)] /Names [(a.txt) 6 0 R] >>',
    '<< /Limits [(b.txt) (b.txt)] /Names [(b.txt) << /Type /Filespec /F (b.txt) /EF << /F 7 0 R >> >>] >>',
    '<< /Type /Filespec /F (a.txt) /UF (a.txt) /DOS (A.TXT) /EF << /F 8 0 R >> >>',
    stream('/Type /EmbeddedFile', 'bee'),
    stream('/Type /EmbeddedFile', 'ay'),
  ]);

async function baked(
  stored: Uint8Array<ArrayBuffer>,
  sources: ReadonlyMap<string, Uint8Array>,
  ...changes: PdfChange[]
) {
  expect((await engine.open(stored)).ok).toBe(true);
  const doc = PdfLiveChanges.load();
  for (const change of changes) expect(PdfChange.apply(doc, change)).toBeNull();
  const result = await engine.bake(PdfLiveChanges.encode(doc), sources);
  if (!result.ok) throw new Error(`not baked: ${JSON.stringify(result)}`);
  return result;
}

/** The files a PDF lists, as name, description and bytes read out. */
async function listOf(bytes: Uint8Array<ArrayBuffer>) {
  expect((await engine.open(bytes)).ok).toBe(true);
  const { files } = await engine.embeddedFiles();
  return Promise.all(
    files.map(async (file, at) => {
      const read = await engine.embeddedFile(at);
      return [
        file.name,
        file.description,
        file.type,
        read.ok ? new TextDecoder().decode(read.bytes) : read.refusal,
      ];
    }),
  );
}

const text = (words: string) => new TextEncoder().encode(words);

async function addedOf(
  words: string,
  over: Partial<AddedEmbeddedFile> = {},
): Promise<AddedEmbeddedFile> {
  return {
    file: await blobKeyOf(text(words)),
    name: 'added.txt',
    size: words.length,
    type: 'text/plain',
    description: '',
    added: Date.UTC(2026, 11, 20),
    ...over,
  };
}

describe('embedded files in the file', () => {
  it('lists the stored files by their places in the name tree', async () => {
    expect((await engine.open(kidsPdf())).ok).toBe(true);
    expect((await engine.embeddedFiles()).files.map(({ id, name }) => [id, name])).toEqual([
      ['f:0', 'a.txt'],
      ['f:1', 'b.txt'],
    ]);
  });

  it('renames and describes a file of the stored file as an addition, its bytes untouched', async () => {
    const stored = embeddedFilesPdf();
    const result = await baked(
      stored,
      new Map(),
      PdfChange.editedEmbeddedFile('f:0', { name: 'minutes.txt', description: '' }),
      PdfChange.editedEmbeddedFile('f:1', { description: 'A program' }),
    );
    expect(result.kind).toBe('addition');
    expect(result.bytes.subarray(0, stored.length)).toEqual(stored);
    expect(await listOf(result.bytes)).toEqual([
      ['minutes.txt', '', 'text/plain', 'hello'],
      ['..run.exe', 'A program', '', 'MZ'],
    ]);
    expect(logged).toContain('[pdf] embedded-files-written added=0 renamed=2 removed=0 lost=0');
  });

  it('drops the old names a renamed file specification carries', async () => {
    const stored = kidsPdf();
    const result = await baked(
      stored,
      new Map(),
      PdfChange.editedEmbeddedFile('f:0', { name: 'z.txt' }),
    );
    const appended = new TextDecoder('latin1').decode(result.bytes.subarray(stored.length));
    expect(appended).toContain('/UF (z.txt)');
    expect(appended).not.toContain('/DOS');
    expect((await listOf(result.bytes)).map(([name]) => name)).toEqual(['z.txt', 'b.txt']);
  });

  it('deletes a file of the stored file, keeping the others, a direct one moved to its own object', async () => {
    const result = await baked(kidsPdf(), new Map(), PdfChange.removeEmbeddedFile('f:0'));
    expect(await listOf(result.bytes)).toEqual([['b.txt', '', '', 'bee']]);
  });

  it('takes the tree away when its last file is deleted', async () => {
    const result = await baked(
      embeddedFilesPdf(),
      new Map(),
      PdfChange.removeEmbeddedFile('f:0'),
      PdfChange.removeEmbeddedFile('f:1'),
    );
    expect(await listOf(result.bytes)).toEqual([]);
  });

  it('embeds an added file with its name, type, description and dates, keyed apart from a twin', async () => {
    const one = await addedOf('one', { name: 'notes.txt', description: 'Mine' });
    const two = await addedOf('two', { name: 'notes.txt', added: one.added + 1 });
    const result = await baked(
      embeddedFilesPdf(),
      new Map([
        [one.file, text('one')],
        [two.file, text('two')],
      ]),
      PdfChange.addedEmbeddedFile('n:one', one),
      PdfChange.addedEmbeddedFile('n:two', two),
    );
    expect(result.kind).toBe('addition');
    // The tree sorted by key: "notes (2).txt", "notes (3).txt", "notes.txt", then "run.exe".
    expect(await listOf(result.bytes)).toEqual([
      ['notes.txt', 'Mine', 'text/plain', 'one'],
      ['notes.txt', '', 'text/plain', 'two'],
      ['notes.txt', 'Meeting notes', 'text/plain', 'hello'],
      ['..run.exe', '', '', 'MZ'],
    ]);
    expect(new TextDecoder('latin1').decode(result.bytes)).toContain('(notes \\(2\\).txt)');
    expect(new TextDecoder('latin1').decode(result.bytes)).toContain('/ModDate (D:20261220');
  });

  it('embeds an added file in a PDF with none', async () => {
    const one = await addedOf('one');
    const result = await baked(
      await textPdf(1),
      new Map([[one.file, text('one')]]),
      PdfChange.addedEmbeddedFile('n:one', one),
    );
    expect(await listOf(result.bytes)).toEqual([['added.txt', '', 'text/plain', 'one']]);
  });

  it('passes over a place the file does not hold, and counts it lost', async () => {
    const result = await baked(
      embeddedFilesPdf(),
      new Map(),
      PdfChange.editedEmbeddedFile('f:9', { name: 'x.txt' }),
    );
    expect((await listOf(result.bytes)).map(([name]) => name)).toEqual(['notes.txt', '..run.exe']);
    expect(logged).toContain('[pdf] embedded-files-written added=0 renamed=0 removed=0 lost=1');
  });

  it('refuses a bake whose added file is not handed in', async () => {
    const one = await addedOf('one');
    expect((await engine.open(embeddedFilesPdf())).ok).toBe(true);
    const doc = PdfLiveChanges.load();
    expect(PdfChange.apply(doc, PdfChange.addedEmbeddedFile('n:one', one))).toBeNull();
    expect(await engine.bake(PdfLiveChanges.encode(doc), new Map())).toMatchObject({
      ok: false,
      refusal: 'pictures-unavailable',
    });
  });
});
