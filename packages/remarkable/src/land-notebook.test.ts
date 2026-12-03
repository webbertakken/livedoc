import { describe, expect, it } from 'vitest';
import { MAX_ELEMENTS_PER_TAB } from '@livedoc/document';
import { landNotebook, notebookReport } from './land-notebook';
import { readNotebook, type RmNotebook } from './notebook';
import { BLANK_PAGE_ID } from './notebook-scenes';
import { fixture } from './testing/pages';
import { rmdoc } from './testing/rmdoc';

// docs/specs/020-import-export/remarkable-import.md "Documents", "The CLI door": each page landed as the editor and the
// CLI land it, a tab in Sketch mode named "Page N"; a page that cannot be read or land is a named refusal.

const OLD_PAGE = new TextEncoder().encode('reMarkable .lines file, version=5          ');
const notebookOf = async (pages: { id: string; bytes?: Uint8Array }[]): Promise<RmNotebook> => {
  const read = await readNotebook(rmdoc({ pages }));
  if (!read.ok) throw new Error(read.rejection);
  return read.notebook;
};
let n = 0;
const options = { mintId: () => `e${++n}` };

describe('landNotebook', () => {
  it('lands each page as a Sketch tab named after its number', async () => {
    const pages = landNotebook(
      await notebookOf([
        { id: 'p1', bytes: fixture('Normal_AB.rm') },
        { id: 'p2', bytes: OLD_PAGE },
        { id: 'p3' },
      ]),
      options,
    );
    expect(pages.map((p) => [p.pageId, p.number, p.ok])).toEqual([
      ['p1', 1, true],
      ['p2', 2, false],
      ['p3', 3, true],
    ]);
    const first = pages[0]!;
    if (!first.ok) throw new Error('refused');
    expect(first.tab).toMatchObject({
      name: 'Page 1',
      opensIn: 'draw',
      backgroundPattern: 'blank',
    });
    expect(first.tab.elements.some((e) => e.type === 'text')).toBe(true);
    expect(first.report.landed.text).toBe(1);
    expect(pages[1]).toEqual({
      pageId: 'p2',
      number: 2,
      ok: false,
      rejection: 'page-too-old',
      message: 'A page from older tablet software was skipped.',
    });
  });

  it('lands a notebook of no pages as one blank page', async () => {
    const [only] = landNotebook(await notebookOf([]), options);
    expect(only).toMatchObject({
      pageId: BLANK_PAGE_ID,
      number: 1,
      ok: true,
      tab: { elements: [] },
    });
  });

  it('refuses a page that lands more than a tab holds as page-too-large', async () => {
    const notebook = await notebookOf([{ id: 'p1', bytes: fixture('Lines_v2.rm') }]);
    const page = notebook.pages[0]!;
    if (!page.read.ok) throw new Error('unread');
    const line = page.read.page.lines[0]!;
    const crowded: RmNotebook = {
      ...notebook,
      pages: [
        {
          ...page,
          read: {
            ok: true,
            page: {
              ...page.read.page,
              lines: Array.from({ length: MAX_ELEMENTS_PER_TAB + 1 }, () => line),
            },
          },
        },
      ],
    };
    const [refused] = landNotebook(crowded, options);
    expect(refused).toMatchObject({ pageId: 'p1', ok: false, rejection: 'page-too-large' });
  });

  it('writes its trace through the log it is given', async () => {
    const lines: string[] = [];
    landNotebook(await notebookOf([{ id: 'p1', bytes: fixture('Lines_v2.rm') }]), {
      ...options,
      log: (message) => lines.push(message),
    });
    expect(lines.length).toBeGreaterThan(0);
  });
});

describe('notebookReport', () => {
  it('sums what landed and lists the pages refused', async () => {
    const pages = landNotebook(
      await notebookOf([
        { id: 'p1', bytes: fixture('Normal_AB.rm') },
        { id: 'p2', bytes: OLD_PAGE },
        { id: 'p3', bytes: fixture('Lines_v2.rm') },
      ]),
      options,
    );
    const report = notebookReport(pages);
    expect(report.pages).toBe(3);
    expect(report.landed.text).toBe(1);
    expect(report.landed.ink).toBeGreaterThan(0);
    expect(report.pageErrors).toEqual([
      {
        page: 2,
        pageId: 'p2',
        error: 'page-too-old',
        message: 'A page from older tablet software was skipped.',
      },
    ]);
  });
});
