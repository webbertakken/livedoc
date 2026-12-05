import { describe, expect, it } from 'vitest';
import { layerFingerprint, MAX_ELEMENTS_PER_TAB } from '@livedoc/document';
import { readNotebook, RM_REJECTION_COPY, type RmNotebook } from '@livedoc/remarkable';
import { fixture, rmdoc } from '@livedoc/remarkable/testing';
import { remarkableDocumentSource } from './new-document';

// docs/specs/020-import-export/remarkable-import.md "Documents": a notebook becomes one document, a tab per page in
// page order named "Page N" (R5) opening in Sketch mode, named and dated after the notebook; a page that cannot be
// read is named and the others land; a notebook none of whose pages lands is refused whole.

const seams = { hugText: async <T>(els: T) => els };
const o = { ownerId: 'owner', offline: false, ...seams };
const OLD_PAGE = new TextEncoder().encode('reMarkable .lines file, version=5          ');

async function notebookOf(pages: { id: string; bytes?: Uint8Array }[]): Promise<RmNotebook> {
  const read = await readNotebook(rmdoc({ pages }));
  if (!read.ok) throw new Error(read.message);
  return read.notebook;
}

const noProgress = () => {};

describe('remarkableDocumentSource', () => {
  it('names and dates the document after the notebook, as ISO dates', async () => {
    const source = remarkableDocumentSource(await notebookOf([{ id: 'p1' }]), o);
    expect(source).toMatchObject({
      name: 'Meeting notes',
      kind: 'whiteboard',
      tooBig: RM_REJECTION_COPY['notebook-too-big'],
      createdAt: new Date(1764400000000).toISOString(),
      modifiedAt: new Date(1764403600000).toISOString(),
    });
  });

  it('leaves the dates out when the notebook states none', async () => {
    const notebook: RmNotebook = { ...(await notebookOf([])), createdAt: undefined };
    const { createdAt, modifiedAt, ...rest } = notebook;
    void createdAt;
    void modifiedAt;
    const source = remarkableDocumentSource(rest, o);
    expect(source.createdAt).toBeUndefined();
    expect(source.modifiedAt).toBeUndefined();
  });

  it('makes a tab per page in page order, each opening in Sketch mode with its strokes and text', async () => {
    const source = remarkableDocumentSource(
      await notebookOf([
        { id: 'p1', bytes: fixture('Normal_AB.rm') },
        { id: 'p2', bytes: fixture('Lines_v2.rm') },
        { id: 'p3' },
      ]),
      o,
    );
    const prepared = await source.prepare(noProgress);
    if ('error' in prepared) throw new Error(prepared.error);
    expect(prepared.tabs.map((t) => [t.name, t.opensIn, t.templateChosen])).toEqual([
      ['Page 1', 'draw', true],
      ['Page 2', 'draw', true],
      ['Page 3', 'draw', true],
    ]);
    expect(prepared.tabs[0]!.elements.some((e) => e.type === 'text')).toBe(true);
    expect(prepared.tabs[1]!.elements.length).toBeGreaterThan(0);
    expect(prepared.tabs[2]!.elements).toEqual([]);
    expect(prepared.report.landed.text).toBe(1);
    expect(prepared.report.landed.ink).toBeGreaterThan(0);
    expect(prepared.failures).toBeUndefined();
  });

  // docs/specs/020-import-export/remarkable-import.md "Importing again": an origin of its own, each page's tab at
  // the revision a created tab starts at (agent-changesets.md CS2).
  it('records the notebook origin of the pages that landed, each with its elements\u2019 fingerprint', async () => {
    const notebook = await notebookOf([
      { id: 'p1', bytes: fixture('Normal_AB.rm') },
      { id: 'p2', bytes: OLD_PAGE },
      { id: 'p3' },
    ]);
    const prepared = await remarkableDocumentSource(notebook, o).prepare(noProgress);
    if ('error' in prepared) throw new Error(prepared.error);
    expect(prepared.notebookOrigin).toEqual({
      notebookId: notebook.id,
      modifiedAt: 1764403600000,
      pages: [
        {
          pageId: 'p1',
          tabId: prepared.tabs[0]!.id,
          rev: 1,
          fingerprint: layerFingerprint(prepared.tabs[0]!.elements),
        },
        {
          pageId: 'p3',
          tabId: prepared.tabs[1]!.id,
          rev: 1,
          fingerprint: layerFingerprint(prepared.tabs[1]!.elements),
        },
      ],
    });
  });

  it('records no origin for a notebook without a valid modified date', async () => {
    const notebook = { ...(await notebookOf([])), modifiedAt: 5 };
    const prepared = await remarkableDocumentSource(notebook, o).prepare(noProgress);
    if ('error' in prepared) throw new Error(prepared.error);
    expect(prepared.notebookOrigin).toBeUndefined();
  });

  it('lands a notebook with no pages as one empty tab', async () => {
    const prepared = await remarkableDocumentSource(await notebookOf([]), o).prepare(noProgress);
    if ('error' in prepared) throw new Error(prepared.error);
    expect(prepared.tabs.map((t) => [t.name, t.elements.length])).toEqual([['Page 1', 0]]);
  });

  it("names each page that can't be read, and lands the others", async () => {
    const prepared = await remarkableDocumentSource(
      await notebookOf([
        { id: 'p1', bytes: OLD_PAGE },
        { id: 'p2', bytes: fixture('Normal_AB.rm') },
        { id: 'p3', bytes: new TextEncoder().encode('not a page') },
      ]),
      o,
    ).prepare(noProgress);
    if ('error' in prepared) throw new Error(prepared.error);
    expect(prepared.tabs.map((t) => t.name)).toEqual(['Page 2']);
    expect(prepared.failures).toEqual([
      { title: 'Meeting notes, Page 1', message: RM_REJECTION_COPY['page-too-old'] },
      { title: 'Meeting notes, Page 3', message: RM_REJECTION_COPY['page-unreadable'] },
    ]);
  });

  it('names a page with more lines than a tab holds in the landing words, and lands the others', async () => {
    const line = {
      tool: 15,
      colour: 0,
      thicknessScale: 2,
      layer: 0,
      points: [{ x: 0, y: 0, speed: 0, direction: 0, width: 8, pressure: 128 }],
    };
    const base = await notebookOf([{ id: 'p1' }, { id: 'p2' }]);
    const dense: RmNotebook = {
      ...base,
      pages: [
        base.pages[0]!,
        {
          id: 'p2',
          number: 2,
          read: {
            ok: true,
            page: {
              lines: Array.from({ length: MAX_ELEMENTS_PER_TAB + 1 }, () => line),
              layers: { withLines: 1, hidden: 0 },
              unknownBlocks: 0,
              unreadableBlocks: 0,
              glyphs: 0,
            },
          },
        },
      ],
    };
    const prepared = await remarkableDocumentSource(dense, o).prepare(noProgress);
    if ('error' in prepared) throw new Error(prepared.error);
    expect(prepared.tabs.map((t) => t.name)).toEqual(['Page 1']);
    expect(prepared.failures).toEqual([
      {
        title: 'Meeting notes, Page 2',
        message: `This board has more than the ${MAX_ELEMENTS_PER_TAB.toLocaleString('en-GB')} elements a tab can hold.`,
      },
    ]);
  });

  it("refuses a notebook none of whose pages lands, with its first page's rejection", async () => {
    const prepared = await remarkableDocumentSource(
      await notebookOf([
        { id: 'p1', bytes: new TextEncoder().encode('not a page') },
        { id: 'p2', bytes: OLD_PAGE },
      ]),
      o,
    ).prepare(noProgress);
    expect(prepared).toEqual({ error: RM_REJECTION_COPY['page-unreadable'] });
  });
});
