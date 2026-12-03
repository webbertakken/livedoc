import { MAX_ELEMENTS_PER_TAB, type TextElement } from '@livedoc/document';
import { describe, expect, it } from 'vitest';
import type { BoardKey } from './board-key';
import { landBoardNotes, notesLayerName, RM_NOTES_LAYER } from './board-notes';
import { RM_NOTE } from './mapping';
import { readNotebook, type RmNotebook } from './notebook';
import { fixture } from './testing/pages';
import { rmdoc } from './testing/rmdoc';

// remarkable-import.md "Notes on a board", R10, R32 to R34.

const KEY: BoardKey = {
  v: 1,
  documentId: 'd1',
  tabId: 't1',
  rect: { x: -100, y: 50, width: 2808, height: 3744 },
};

let n = 0;
const mintId = () => `id-${++n}`;

const annotated = async (
  pages: { id: string; redir?: number; bytes?: Uint8Array }[],
): Promise<RmNotebook> => {
  const read = await readNotebook(
    rmdoc({
      content: {
        fileType: 'pdf',
        cPages: {
          pages: pages.map((p, i) => ({
            id: p.id,
            idx: { value: String.fromCharCode(97 + i) },
            ...(p.redir === undefined ? {} : { redir: { value: p.redir } }),
          })),
        },
      },
      pages,
    }),
    { annotated: 'read' },
  );
  if (!read.ok) throw new Error(read.rejection);
  return read.notebook;
};

describe('the notes layer’s name', () => {
  it('is "reMarkable notes", or under --as-new the first number free from 2', () => {
    expect(RM_NOTES_LAYER).toBe('reMarkable notes');
    expect(notesLayerName([], false)).toBe('reMarkable notes');
    expect(notesLayerName(['reMarkable notes'], true)).toBe('reMarkable notes 2');
    expect(notesLayerName(['reMarkable notes 2', 'reMarkable notes 3'], true)).toBe(
      'reMarkable notes 4',
    );
  });
});

describe('landBoardNotes', () => {
  it('lands the board page framed onto the key’s rectangle, added pages counted', async () => {
    const notebook = await annotated([
      { id: 'board', redir: 0, bytes: fixture('Normal_AB.rm') },
      { id: 'added', bytes: fixture('Lines_v2.rm') },
    ]);
    const landed = landBoardNotes(notebook, KEY, { mintId });
    if (!landed.ok) throw new Error(landed.rejection);
    expect(landed.pageId).toBe('board');
    expect(landed.elements.length).toBeGreaterThan(0);
    expect(landed.report.skipped).toContainEqual({ rule: RM_NOTE.addedPages, count: 1 });
    // The same page unframed, doubled and moved: the rectangle is twice the 1404-unit page.
    const plain = landBoardNotes(
      notebook,
      { ...KEY, rect: { x: 0, y: 0, width: 1404, height: 1872 } },
      {
        mintId,
      },
    );
    if (!plain.ok) throw new Error(plain.rejection);
    const [framed] = landed.elements as TextElement[];
    const [unframed] = plain.elements as TextElement[];
    expect(framed!.type).toBe('text');
    expect(framed!.x).toBeCloseTo(unframed!.x * 2 - 100, 3);
    expect(framed!.y).toBeCloseTo(unframed!.y * 2 + 50, 3);
    expect(framed!.width).toBeCloseTo(unframed!.width * 2, 3);
  });

  it('counts nothing when no page was added', async () => {
    const landed = landBoardNotes(
      await annotated([{ id: 'board', redir: 0, bytes: fixture('Normal_AB.rm') }]),
      KEY,
      { mintId },
    );
    expect(landed.ok && landed.report.skipped).toEqual([]);
  });

  it('refuses a notebook with no page showing the PDF’s page as a file it cannot read', async () => {
    expect(landBoardNotes(await annotated([{ id: 'added' }]), KEY, { mintId })).toEqual({
      ok: false,
      rejection: 'zip-damaged',
      message: "This file couldn't be read.",
    });
  });

  it('refuses a board page it cannot read with that page’s rejection', async () => {
    const old = new TextEncoder().encode('reMarkable .lines file, version=5          ');
    const landed = landBoardNotes(await annotated([{ id: 'board', redir: 0, bytes: old }]), KEY, {
      mintId,
    });
    expect(landed).toMatchObject({ ok: false, rejection: 'page-too-old' });
  });

  it('refuses a board page that lands more than a tab holds', async () => {
    const notebook = await annotated([{ id: 'board', redir: 0, bytes: fixture('Lines_v2.rm') }]);
    const page = notebook.pages[0]!;
    if (!page.read.ok) throw new Error('unread');
    const line = page.read.page.lines[0]!;
    const lines = Array.from({ length: MAX_ELEMENTS_PER_TAB + 1 }, () => line);
    const crowded: RmNotebook = {
      ...notebook,
      pages: [{ ...page, read: { ok: true, page: { ...page.read.page, lines } } }],
    };
    expect(landBoardNotes(crowded, KEY, { mintId })).toMatchObject({
      ok: false,
      rejection: 'page-too-large',
    });
  });

  it('writes its trace through the log it is given', async () => {
    const lines: string[] = [];
    landBoardNotes(
      await annotated([{ id: 'board', redir: 0, bytes: fixture('Normal_AB.rm') }]),
      KEY,
      { mintId, log: (message) => lines.push(message) },
    );
    expect(lines.length).toBeGreaterThan(0);
  });
});
