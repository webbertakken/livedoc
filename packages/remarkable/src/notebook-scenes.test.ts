import { describe, expect, it } from 'vitest';
import { readNotebook } from './notebook';
import { BLANK_PAGE_ID, notebookScenes } from './notebook-scenes';
import { fixture } from './testing/pages';
import { rmdoc } from './testing/rmdoc';

const notebook = async (pages: { id: string; bytes?: Uint8Array }[]) => {
  const r = await readNotebook(rmdoc({ pages }));
  if (!r.ok) throw new Error(r.rejection);
  return r.notebook;
};

describe('notebookScenes', () => {
  it('makes a scene per page and refuses a page by name', async () => {
    const v5 = new TextEncoder().encode('reMarkable .lines file, version=5          ');
    const scenes = notebookScenes(
      await notebook([
        { id: 'a', bytes: fixture('Lines_v2.rm') },
        { id: 'b', bytes: v5 },
      ]),
    );
    expect(scenes[0]).toMatchObject({
      pageId: 'a',
      number: 1,
      ok: true,
      scene: { title: 'Page 1' },
    });
    expect(scenes[1]).toEqual({
      pageId: 'b',
      number: 2,
      ok: false,
      rejection: 'page-too-old',
      message: 'A page from older tablet software was skipped.',
    });
  });

  it('makes one empty page of a notebook with none', async () => {
    const [only, ...rest] = notebookScenes(await notebook([]));
    expect(rest).toEqual([]);
    expect(only).toMatchObject({
      pageId: BLANK_PAGE_ID,
      ok: true,
      scene: { title: 'Page 1', items: [] },
    });
  });
});
