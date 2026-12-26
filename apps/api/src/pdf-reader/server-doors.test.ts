// docs/specs/035-pdf-documents/performance.md "What a file asks for": a file of two kilobytes that draws two million
// times is refused by every door of the server that reads PDFs, in words, before the engine has it; and an honest file
// of a thousand pages is read by them.
import { serialize } from 'node:v8';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PDF_SERVER_READ_MAX_PAGES } from '@livedoc/pdf-documents';
import { rawPdf } from '@livedoc/pdf-documents/testing';
import { bookPdf, catalog, nestedFormsPdf, pageTree } from '@livedoc/pdf-documents/testing/hostile';
import { testFilesBucket } from '../blob-store/test-files-bucket';
import { makePdfDocument, storeBlob } from '../pdf-documents/pdf-room-test-kit';
import { pdfFileReading } from '../pdf-documents/pdf-search-text';
import { handleDocuments } from '../routes/documents';
import { makeTestRouteContext } from '../routes/test-route-context';
import type { PdfChangesetAsked, PdfReader, PdfTabFiles } from './pdf-reader';
import { readHere } from './read-here';
import { sqliteD1, type SqliteD1 } from '../test-sqlite-d1';

let db: SqliteD1;

beforeEach(() => {
  db = sqliteD1();
  db.env.FILES = testFilesBucket();
  for (const level of ['info', 'warn', 'log', 'error'] as const)
    vi.spyOn(console, level).mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

async function stored(bytes: Uint8Array<ArrayBuffer>) {
  const blob = await storeBlob(db.env, bytes);
  expect(await makePdfDocument(db.env, blob, bytes.byteLength)).toBe(201);
  return { blob, size: bytes.byteLength };
}
const ask = (method: string, path: string, body?: unknown) =>
  handleDocuments(
    makeTestRouteContext(method, `/api/documents/D/${path}`, {
      env: db.env,
      owner: 'ada',
      ...(body === undefined ? {} : { body }),
    }),
  );
const refusal = async (res: Response) =>
  `${res.status} ${(await res.json<{ error: string }>()).error}`;

describe('a file that asks too much', () => {
  beforeEach(async () => {
    await stored(nestedFormsPdf(18, 4));
  });

  it.each(['overview', 'text', 'fields'])('is refused to an agent’s %s', async (view) => {
    const res = await ask('GET', `pdf-documents/t1/view?view=${view}`);
    expect(await refusal(res)).toBe('422 pdf_asks_too_much');
  });

  it('is refused to a page’s preview', async () => {
    expect(await refusal(await ask('GET', 'pdf-documents/t1/preview?page=1'))).toBe(
      '422 pdf_asks_too_much',
    );
  });

  it('is refused to a changeset, which says why', async () => {
    const res = await ask('POST', 'tabs/t1/changesets', { ops: 'highlight "words"' });
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({
      error: 'pdf_asks_too_much',
      message: expect.stringContaining('opens in the browser') as string,
    });
  });
});

describe('the room of a file that asks too much', () => {
  it('has it counted once, and never again', async () => {
    const file = await stored(nestedFormsPdf(18, 4));
    const reads = vi.spyOn(db.env.FILES!, 'get');
    const first = await pdfFileReading(db.env, 'D', file);
    expect(first).toMatchObject({ state: 'left-alone' });
    for (let drain = 0; drain < 3; drain += 1)
      expect(await pdfFileReading(db.env, 'D', file)).toEqual(first);
    expect(reads).toHaveBeenCalledTimes(1);
  });
});

/** What a Worker's binding does not carry: an object of a class of ours or a library's, a function. */
function notPlain(value: unknown, at = 'answer'): string[] {
  if (typeof value === 'function') return [at];
  if (typeof value !== 'object' || value === null || value instanceof Uint8Array) return [];
  if (value instanceof Map || value instanceof Set)
    return [...value].flatMap((entry, index) => notPlain(entry, `${at}(${index})`));
  if (!Array.isArray(value) && Object.getPrototypeOf(value) !== Object.prototype) return [at];
  return Object.entries(value).flatMap(([key, entry]) => notPlain(entry, `${at}.${key}`));
}

// agents.md "What a view reads": a small file can hold a great many pages.
it('refuses an agent’s view of a file of more pages than a server reads', async () => {
  const pages = PDF_SERVER_READ_MAX_PAGES + 1;
  const kids = Array.from({ length: pages }, (_, at) => `${3 + at} 0 R`);
  const page = '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 9 9] >>';
  await stored(rawPdf([catalog(), pageTree(kids.join(' '), pages), ...kids.map(() => page)]));
  expect(await refusal(await ask('GET', 'pdf-documents/t1/view?view=overview'))).toBe(
    '413 pdf_too_large_for_server',
  );
});

describe('an honest file of 1,000 pages', () => {
  it('is read for search, and by an agent', { timeout: 30_000 }, async () => {
    const file = await stored(bookPdf(1_000));
    const reading = await pdfFileReading(db.env, 'D', file, 1_000);
    expect(reading).toMatchObject({ state: 'read' });
    const page = await ask('GET', 'pdf-documents/t1/view?view=text&pages=1000');
    expect(page.status).toBe(200);
    expect(await page.text()).toContain('Page 1000 line 50');
  });

  it(
    'is changed by an agent, all that crosses to the reader and back within what a binding carries',
    {
      timeout: 30_000,
    },
    async () => {
      await stored(bookPdf(1_000));
      const here = readHere({ FILES: db.env.FILES! });
      const crossed: number[] = [];
      // A binding copies what is asked and answered, a function but by its name, 32 MiB at most.
      db.env.PDF_READER = {
        changeset: async (tab: PdfTabFiles, asked: PdfChangesetAsked) => {
          const { objectOf: _, ...values } = tab;
          const answer = await here.changeset(tab, structuredClone(asked));
          expect(notPlain(answer)).toEqual([]);
          crossed.push(serialize(values).length, serialize(asked).length, serialize(answer).length);
          return structuredClone(answer);
        },
      } as unknown as PdfReader;
      const res = await ask('POST', 'tabs/t1/changesets?dryRun=1', {
        ops: 'highlight "Page 700 line 49"',
      });
      expect(await res.json()).toMatchObject({ dryRun: true, results: [expect.anything()] });
      expect(Math.max(...crossed)).toBeLessThan(1024 * 1024);
    },
  );
});
