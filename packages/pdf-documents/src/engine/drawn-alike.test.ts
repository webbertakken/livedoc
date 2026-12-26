import { beforeAll, describe, expect, it } from 'vitest';
import { rawPdf, readerWasm, stream } from '../testing/fixtures';
import { noteDrawn, writtenAlike, type PagesDrawn } from './drawn-alike';
import { startReader, type Pdfium } from './reader';
import { withReaderFile } from './reader-file';

// saving.md "A page written anew": a page a redaction or a removal writes draws what it drew before, or is refused.

let pdfium: Pdfium;

beforeAll(async () => {
  pdfium = await startReader(readerWasm());
});

const page = (content: string): Uint8Array<ArrayBuffer> =>
  rawPdf([
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] /Contents 4 0 R /Resources << >> >>',
    stream('', content),
  ]);

const drawnOf = (bytes: Uint8Array): PagesDrawn => {
  const drawn: PagesDrawn = new Map();
  withReaderFile(pdfium, bytes, null, (file) =>
    file.withPage(0, (loaded) => noteDrawn(drawn, file, 0, loaded)),
  );
  return drawn;
};

const SQUARE = '1 0 0 rg 10 10 50 50 re f';

describe('writtenAlike', () => {
  const logged: string[] = [];
  /** What is answered for each file written in turn, its page to draw what `before` drew. */
  const alike = (files: readonly (Uint8Array<ArrayBuffer> | null)[], drawn: PagesDrawn) => {
    logged.length = 0;
    const left = [...files];
    return writtenAlike(
      pdfium,
      null,
      (line) => logged.push(line),
      () => {
        const bytes = left.shift();
        return bytes ? { bytes, drawn } : null;
      },
    );
  };
  const [whole, less] = [page(`q ${SQUARE} Q`), page('1 0 0 rg 10 10 50 40 re f')];

  it('answers a file whose page draws what it drew', () => {
    expect(alike([whole], drawnOf(page(SQUARE)))).toBe(whole);
    expect(logged).toEqual([]);
  });

  it('writes once more where a page lost some of it, and then says so', () => {
    const lost = '[pdf] page-lost page=1 share=0.05';
    expect(alike([less, whole], drawnOf(page(SQUARE)))).toBe(whole);
    expect(logged).toEqual([lost, '[pdf] page-lost again']);
    expect(alike([less, less, whole], drawnOf(page(SQUARE)))).toBe('lost');
    expect(logged).toEqual([lost, '[pdf] page-lost again', lost]);
  });

  it('holds a page that could not be drawn, or a file that cannot be read, for lost', () => {
    expect(alike([whole, whole], new Map([[0, null]]))).toBe('lost');
    expect(alike([whole, whole], new Map([[7, drawnOf(whole).get(0)!]]))).toBe('lost');
    const unread = new Uint8Array([1, 2, 3]);
    expect(alike([unread, unread], drawnOf(whole))).toBe('lost');
  });

  it('answers nothing where nothing was written', () => {
    expect(alike([null], drawnOf(whole))).toBeNull();
  });
});
