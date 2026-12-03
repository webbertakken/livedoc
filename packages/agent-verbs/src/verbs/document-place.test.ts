import { describe, expect, it } from 'vitest';
import { contextOf, DOC_A, DOC_B, DOC_C, fakeApi, library } from '../testing/fake-api';
import { documentMove, documentWhere } from './document-place';

// docs/specs/015-api/cli.md CLI91, CLI92: a document filed in a folder or at the top, and where documents are.

const FOLDER = 'f0000001-games';
const folders = {
  '/folders': {
    folders: [
      { id: FOLDER, name: 'Minigames', parentId: null, teamId: null, ownerId: 'u', createdAt: 1 },
    ],
  },
};

describe('document move', () => {
  function placing() {
    const sent: unknown[] = [];
    const api = fakeApi({
      ...library,
      ...folders,
      [`/documents/${DOC_C}`]: { document: { tabs: [] } },
      [`/documents/${DOC_C}/folder`]: async (request: Request) => {
        sent.push(await request.json());
        return Response.json({ document: {} });
      },
    });
    return { api, sent };
  }

  it('files a document in a folder', async () => {
    const { api, sent } = placing();
    const output = await documentMove.run!(contextOf(api), { doc: 'Shop', to: 'Minigames' });
    expect(sent).toEqual([{ folderId: FOLDER, teamId: null }]);
    expect(output).toEqual({ id: DOC_C, folderId: FOLDER, name: 'Shop', path: 'Minigames' });
    expect(documentMove.text!(output)).toEqual(['~ document bbbb0000 "Shop" in "Minigames"']);
    expect(documentMove.json!(output)).toEqual({ id: DOC_C, folderId: FOLDER });
  });

  it('files it at the top of My documents with root', async () => {
    const { api, sent } = placing();
    const output = await documentMove.run!(contextOf(api), { doc: 'Shop', to: 'root' });
    expect(sent).toEqual([{ folderId: null, teamId: null }]);
    expect(documentMove.text!(output)).toEqual(['~ document bbbb0000 "Shop" in /']);
  });
});

describe('document where', () => {
  const api = () =>
    fakeApi({
      ...library,
      ...folders,
      [`/documents/${DOC_A}`]: { document: { id: DOC_A, folderId: FOLDER, tabs: [] } },
      [`/documents/${DOC_B}`]: () => Response.json({ error: 'document_trashed' }, { status: 410 }),
      '/trash': { trash: [{ id: DOC_B, name: 'Auth flow v2', folderId: null, teamId: null }] },
    });

  it('says where each document is, in the order asked, and which cannot be found', async () => {
    const output = await documentWhere.run!(contextOf(api()), { docs: [DOC_A, DOC_B, DOC_C] });
    expect(documentWhere.json!(output)).toEqual({
      documents: [
        { id: DOC_A, folderId: FOLDER, trashed: false },
        { id: DOC_B, folderId: null, trashed: true },
        { id: DOC_C, error: 'not_found' },
      ],
    });
    expect(documentWhere.text!(output)).toEqual([
      `${DOC_A}  "Minigames"`,
      `${DOC_B}  /  trashed`,
      `${DOC_C}  not found`,
    ]);
  });

  it('reads a document trashed out of reach of the Trash list as not found', async () => {
    const reach = fakeApi({
      ...library,
      ...folders,
      [`/documents/${DOC_A}`]: () => Response.json({ error: 'document_trashed' }, { status: 410 }),
      '/trash': { trash: [] },
    });
    expect(await documentWhere.run!(contextOf(reach), { docs: [DOC_A] })).toMatchObject({
      documents: [{ id: DOC_A, error: 'not_found' }],
    });
  });

  it('names a folder it cannot see by its id', () => {
    expect(
      documentWhere.text!({
        documents: [{ id: DOC_A, folderId: 'f-team', trashed: false }],
        paths: {},
      }),
    ).toEqual([`${DOC_A}  "f-team"`]);
  });

  it('passes on a request that never got an answer', async () => {
    const offline = fakeApi({
      ...library,
      [`/documents/${DOC_A}`]: () => {
        throw new TypeError('fetch failed');
      },
    });
    await expect(documentWhere.run!(contextOf(offline), { docs: [DOC_A] })).rejects.toThrow(
      'fetch failed',
    );
  });

  it('passes on a failure that is not about the document', async () => {
    const down = fakeApi({
      ...library,
      ...folders,
      [`/documents/${DOC_A}`]: () => Response.json({ error: 'boom' }, { status: 500 }),
    });
    await expect(documentWhere.run!(contextOf(down), { docs: [DOC_A] })).rejects.toMatchObject({
      status: 500,
    });
  });

  it('takes 1 to 20 documents', () => {
    const ids = (n: number) => Array.from({ length: n }, (_, i) => `d${i}`);
    expect(documentWhere.input.safeParse({ docs: ids(20) }).success).toBe(true);
    expect(documentWhere.input.safeParse({ docs: ids(21) }).success).toBe(false);
    expect(documentWhere.input.safeParse({ docs: [] }).success).toBe(false);
  });
});
