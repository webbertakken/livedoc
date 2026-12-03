import { describe, expect, it } from 'vitest';
import { contextOf, fakeApi, library } from '../testing/fake-api';
import { notebookImport, notebookLs } from './notebook';

// docs/specs/015-api/cli.md CLI93; docs/specs/020-import-export/remarkable-import.md "What the CLI prints".

const origin = (notebookId: string) => ({ notebookId, modifiedAt: 1, syncedAt: 2, pages: [] });

describe('notebook ls', () => {
  const api = () =>
    fakeApi({
      ...library,
      '/folders': {
        folders: [
          { id: 'f1', name: 'Notes', parentId: null, teamId: null, ownerId: 'u', createdAt: 1 },
        ],
      },
      '/documents?notebooks=all': {
        notebooks: [
          {
            documentId: 'd1',
            name: 'A',
            folderId: 'f1',
            teamId: null,
            inTrash: false,
            notebookOrigin: origin('n1'),
          },
          {
            documentId: 'd2',
            name: 'B',
            folderId: null,
            teamId: null,
            inTrash: true,
            notebookOrigin: origin('n2'),
          },
        ],
      },
    });

  it('lists every document a notebook made, the Trash included', async () => {
    const output = await notebookLs.run!(contextOf(api()), {});
    expect(notebookLs.json!(output)).toEqual({
      notebooks: [
        { notebookId: 'n1', documentId: 'd1', folderId: 'f1', trashed: false },
        { notebookId: 'n2', documentId: 'd2', folderId: null, trashed: true },
      ],
    });
    expect(notebookLs.text!(output)).toEqual(['n1  d1  "Notes"', 'n2  d2  /  trashed']);
    expect(notebookLs.listKey).toBe('notebooks');
  });

  it('names a folder it cannot see by its id', () => {
    expect(
      notebookLs.text!({
        notebooks: [{ notebookId: 'n1', documentId: 'd1', folderId: 'f-team', trashed: false }],
        paths: {},
      }),
    ).toEqual(['n1  d1  "f-team"']);
  });

  it('says when there are none', () => {
    expect(notebookLs.text!({ notebooks: [], paths: {} })).toEqual([
      'no documents made from notebooks yet: livedoc notebook import <file.rmdoc>',
    ]);
  });
});

describe('notebook import', () => {
  it('is the CLI\u2019s own, and refuses --replace-edited with --as-new', () => {
    expect(notebookImport.local).toBe(true);
    expect(notebookImport.input.safeParse({ file: 'a.rmdoc' }).success).toBe(true);
    expect(
      notebookImport.input.safeParse({ file: 'a.rmdoc', replaceEdited: true, asNew: true }).success,
    ).toBe(false);
  });

  it('prints what it did, a line for the document and one for each page refused', () => {
    expect(
      notebookImport.text!({
        target: 'notebook',
        action: 'replaced',
        dryRun: false,
        documentId: 'd1',
        url: 'https://docs.nu/document/d1',
        name: 'Meeting notes',
        notebookId: 'n1',
        notebookModifiedAt: 1,
        layer: null,
        tabs: [
          { pageId: 'p1', tabId: 't1', name: 'Page 1', action: 'replaced', rev: 4 },
          { pageId: 'p2', tabId: 't2', name: 'Page 2', action: 'unchanged', rev: 2 },
        ],
        report: {
          pages: 3,
          landed: { ink: 12, text: 1 },
          degraded: [],
          skipped: [],
          pageErrors: [{ page: 3, pageId: 'p3', error: 'page-too-old', message: 'Old.' }],
        },
      }),
    ).toEqual([
      '~ notebook d1 "Meeting notes" · replaced · 2 tabs · https://docs.nu/document/d1',
      'page 3: Old.',
    ]);
  });

  it('marks a dry run and a new document', () => {
    const [line] = notebookImport.text!({
      target: 'notebook',
      action: 'created',
      dryRun: true,
      documentId: null,
      url: null,
      name: 'Ideas',
      notebookId: 'n2',
      notebookModifiedAt: 1,
      layer: null,
      tabs: [{ pageId: 'p1', tabId: 't1', name: 'Page 1', action: 'created', rev: null }],
      report: { pages: 1, landed: {}, degraded: [], skipped: [], pageErrors: [] },
    });
    expect(line).toBe('+ notebook (new) "Ideas" · created · 1 tab · dry run, nothing written');
  });
});
