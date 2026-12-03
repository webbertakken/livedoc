// docs/specs/020-import-export/remarkable-import.md "The notebook file", "Documents" and "Errors".
import { writeZip } from '@livedoc/office-packages';
import { describe, expect, it } from 'vitest';
import { readNotebook, type RmNotebook } from './notebook';
import { fixture } from './testing/pages';
import { cPages, NOTEBOOK_ID, rmdoc } from './testing/rmdoc';

const ok = async (bytes: Uint8Array<ArrayBuffer>, annotated?: 'read'): Promise<RmNotebook> => {
  const r = await readNotebook(bytes, annotated ? { annotated } : {});
  if (!r.ok) throw new Error(r.rejection);
  return r.notebook;
};
const rejection = async (bytes: Uint8Array<ArrayBuffer>) => {
  const r = await readNotebook(bytes);
  return r.ok ? null : [r.rejection, r.message];
};
const AB = fixture('Normal_AB.rm');
const LINES = fixture('Lines_v2.rm');

describe('readNotebook', () => {
  it('reads the name, dates and pages in the content order', async () => {
    const nb = await ok(
      rmdoc({
        pages: [
          { id: 'p-2', bytes: LINES },
          { id: 'p-1', bytes: AB },
        ],
      }),
    );
    expect(nb).toMatchObject({
      id: NOTEBOOK_ID,
      name: 'Meeting notes',
      createdAt: 1764400000000,
      modifiedAt: 1764403600000,
    });
    expect(nb.pages.map((p) => [p.id, p.number, p.read.ok])).toEqual([
      ['p-2', 1, true],
      ['p-1', 2, true],
    ]);
    expect(nb.annotated).toBeUndefined();
  });

  it('orders pages by their index and leaves deleted ones out', async () => {
    const content = {
      cPages: {
        pages: [
          { id: 'c', idx: { value: 'bc' } },
          { id: 'a', idx: { value: 'ba' } },
          { id: 'gone', idx: { value: 'bb' }, deleted: { timestamp: '1:9', value: 1 } },
          { id: 'b', idx: { value: 'ba' } },
          { id: 'noidx' },
          { idx: { value: 'zz' } },
          'junk',
        ],
      },
    };
    const nb = await ok(rmdoc({ content }));
    expect(nb.pages.map((p) => p.id)).toEqual(['noidx', 'a', 'b', 'c']);
  });

  it('reads the older page list, and the page entries when the content has neither', async () => {
    expect((await ok(rmdoc({ content: { pages: ['x', 7, 'y'] } }))).pages.map((p) => p.id)).toEqual(
      ['x', 'y'],
    );
    const byEntry = await ok(
      rmdoc({
        content: { fileType: 'notebook' },
        pages: [
          { id: 'b', bytes: AB },
          { id: 'a', bytes: AB },
        ],
        extra: [{ name: `${NOTEBOOK_ID}/nested/c.rm`, data: AB }],
      }),
    );
    expect(byEntry.pages.map((p) => p.id)).toEqual(['a', 'b']);
  });

  it('reads a page never written on as an empty page', async () => {
    const nb = await ok(rmdoc({ pages: [{ id: 'blank' }] }));
    expect(nb.pages[0]!.read).toMatchObject({ ok: true, page: { lines: [] } });
  });

  it('refuses a page from older software by page, reading the others', async () => {
    const v5 = new TextEncoder().encode('reMarkable .lines file, version=5          ');
    const nb = await ok(
      rmdoc({
        pages: [
          { id: 'old', bytes: v5 },
          { id: 'new', bytes: AB },
        ],
      }),
    );
    expect(nb.pages.map((p) => p.read.ok)).toEqual([false, true]);
  });

  it('names a blank notebook after its created date, and leaves unreadable dates out', async () => {
    const nb = await ok(
      rmdoc({ metadata: { visibleName: ' ', createdTime: 1764417600000, lastModified: 'soon' } }),
    );
    expect(nb.name).toBe('reMarkable notebook, 29 Nov 2025');
    expect(nb.createdAt).toBe(1764417600000);
    expect(nb.modifiedAt).toBeUndefined();
    const undated = await ok(rmdoc({ metadata: { createdTime: '' } }));
    expect(undated).toMatchObject({ name: 'reMarkable notebook' });
    expect(undated.createdAt).toBeUndefined();
  });

  it('refuses a pick with no notebook in it', async () => {
    const copy = ['no-notebooks', 'No reMarkable notebooks found. Pick a .rmdoc file.'];
    expect(await rejection(writeZip([{ name: 'readme.txt', data: AB }]))).toEqual(copy);
    expect(
      await rejection(
        writeZip([{ name: `${NOTEBOOK_ID}.metadata`, data: new TextEncoder().encode('{}') }]),
      ),
    ).toEqual(copy);
    const two = rmdoc({
      extra: [{ name: 'other.metadata', data: new TextEncoder().encode('{}') }],
    });
    expect(await rejection(two)).toEqual(copy);
    expect(await rejection(rmdoc({ metadata: { type: 'CollectionType' } }))).toEqual(copy);
  });

  it('refuses a file that is no zip, or metadata that is no JSON object', async () => {
    const damaged = ['zip-damaged', "This file couldn't be read."];
    expect(await rejection(new TextEncoder().encode('not a zip'))).toEqual(damaged);
    expect(await rejection(rmdoc({ metadata: '{oops' }))).toEqual(damaged);
    expect(await rejection(rmdoc({ content: '[1, 2]' }))).toEqual(damaged);
  });

  it('refuses a file over the zip reader\u2019s budgets as too big', async () => {
    const huge = new Uint8Array(100 * 1024 * 1024 + 1);
    huge.set([0x50, 0x4b, 0x03, 0x04]);
    expect((await rejection(huge))?.[0]).toBe('notebook-too-big');
  });

  it('refuses an annotated PDF or book, unless asked to read it', async () => {
    const pdf = new TextEncoder().encode('%PDF-1.7');
    const annotated = rmdoc({ extra: [{ name: `${NOTEBOOK_ID}.pdf`, data: pdf }] });
    expect(await rejection(annotated)).toEqual([
      'annotated-pdf',
      'This is an annotated PDF or book. Only notebooks import for now.',
    ]);
    expect(await rejection(rmdoc({ content: { fileType: 'epub' } }))).toEqual([
      'annotated-pdf',
      expect.any(String),
    ]);
    const read = await ok(annotated, 'read');
    expect(read.annotated).toEqual({ kind: 'pdf', bytes: pdf });
    expect((await ok(rmdoc({ content: { fileType: 'pdf' } }), 'read')).annotated).toEqual({
      kind: 'pdf',
    });
  });

  // remarkable-import.md "Notes on a board": the board page is the one that shows the PDF's page.
  it('says which PDF page each page of an annotated notebook shows, from either content form', async () => {
    const content = {
      fileType: 'pdf',
      cPages: {
        pages: [
          { id: 'shown', idx: { value: 'a' }, redir: { timestamp: '1:2', value: 0 } },
          { id: 'added', idx: { value: 'b' } },
          { id: 'odd', idx: { value: 'c' }, redir: { value: -1 } },
          { id: 'half', idx: { value: 'd' }, redir: { value: 1.5 } },
        ],
      },
    };
    const read = await ok(rmdoc({ content }), 'read');
    expect(read.pages.map((p) => [p.id, p.pdfPage])).toEqual([
      ['shown', 0],
      ['added', undefined],
      ['odd', undefined],
      ['half', undefined],
    ]);
    const older = await ok(
      rmdoc({ content: { fileType: 'pdf', pages: ['a', 'b', 'c'], redirectionPageMap: [0, -1] } }),
      'read',
    );
    expect(older.pages.map((p) => p.pdfPage)).toEqual([0, undefined, undefined]);
    // A notebook says nothing of a PDF page.
    const plain = await ok(rmdoc({ content: { pages: ['a'], redirectionPageMap: [0] } }));
    expect(plain.pages[0]).not.toHaveProperty('pdfPage');
  });

  it('never reads thumbnails', async () => {
    const nb = await ok(
      rmdoc({ extra: [{ name: `${NOTEBOOK_ID}.thumbnails/p.png`, data: new Uint8Array([1, 2]) }] }),
    );
    expect(nb.pages).toEqual([]);
    expect(cPages([])).toMatchObject({ fileType: 'notebook' });
  });
});
