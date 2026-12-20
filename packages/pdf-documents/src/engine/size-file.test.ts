// document-tools.md "Size": what takes a file's bytes, each object once in the first part to reach it; a file's
// pictures, embedded files, fields and tags each counted in its part; Other what is left of the file, never below none.
import { describe, expect, it } from 'vitest';
import { FileSize } from '../file-size';
import { embeddedFilesPdf, formPdf, marksPdf, picturesPdf, textPdf } from '../testing/fixtures';
import { taggedPdf } from '../testing/tagged';
import { readSize } from './size-file';
import { openWriter } from './writer';

const sizeOf = async (bytes: Uint8Array<ArrayBuffer>) => {
  const pdf = (await openWriter(bytes, null))!;
  return readSize(pdf, bytes.length);
};

const largest = async (bytes: Uint8Array<ArrayBuffer>) =>
  FileSize.shown(await sizeOf(bytes))[0]!.part;

describe('what takes a file’s bytes', () => {
  it('counts the whole file, the pages in Page content, Other what is left of it', async () => {
    const bytes = await textPdf(2);
    const read = await sizeOf(bytes);
    const sum = [...read.parts.values()].reduce((total, each) => total + each, 0);
    expect(read.bytes).toBe(bytes.length);
    expect(sum).toBe(bytes.length);
    expect(read.parts.get('content')).toBeGreaterThan(0);
  });

  it('counts a picture in Pictures, an embedded file in Embedded files', async () => {
    expect(await largest(picturesPdf())).toBe('pictures');
    expect((await sizeOf(embeddedFilesPdf())).parts.get('embedded')).toBeGreaterThan(0);
  });

  it('counts fields in Fields, marks in Marks, and tags in Structure', async () => {
    expect((await sizeOf(formPdf())).parts.get('fields')).toBeGreaterThan(0);
    expect((await sizeOf(marksPdf())).parts.get('marks')).toBeGreaterThan(0);
    expect((await sizeOf(taggedPdf())).parts.get('structure')).toBeGreaterThan(0);
  });
});

describe('the parts shown', () => {
  it('leave out a part of none, largest first, each with its share', () => {
    const shown = FileSize.shown(
      FileSize.of(
        1_000,
        new Map([
          ['pictures', 600],
          ['fonts', 0],
          ['content', 300],
        ]),
      ),
    );
    expect(shown).toEqual([
      { part: 'pictures', bytes: 600, share: 60 },
      { part: 'content', bytes: 300, share: 30 },
      { part: 'other', bytes: 100, share: 10 },
    ]);
  });
});
