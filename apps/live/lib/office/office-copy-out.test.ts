import { describe, expect, it } from 'vitest';
import {
  copiesOut,
  copyOutIds,
  visibleMenus,
  withoutCopyOut,
  type OfficeCatalogue,
  type OfficeEntry,
} from './office-catalogue';
import { textDocumentMenus } from '@/lib/text-document/text-document-menus';
import { spreadsheetMenus } from '@/lib/spreadsheet/spreadsheet-menus';
import { PDF_MENUS } from '@/lib/pdf-document/pdf-menus';

// docs/specs/013-workspace/copy-out.md "How the editor holds it": an office kind marks what copies the document out;
// while the session may not, the shell neither draws nor binds it.

const item = (id: string): OfficeEntry => ({
  kind: 'item',
  id,
  label: id,
  level: 'view',
  status: 'built',
});
const CATALOGUE: OfficeCatalogue = [
  {
    id: 'file',
    label: 'File',
    entries: [
      item('rename'),
      copiesOut(item('make-a-copy')),
      { kind: 'separator' },
      copiesOut({
        kind: 'submenu',
        id: 'download',
        label: 'Download',
        entries: [item('odt'), item('docx')],
      }),
      { kind: 'separator' },
      copiesOut(item('print')),
    ],
  },
];
const run = { run: () => undefined };
const ACTIONS = { rename: run, 'make-a-copy': run, odt: run, docx: run, print: run };
const ids = (menus: OfficeCatalogue) =>
  menus.flatMap((m) => m.entries.map((e) => (e.kind === 'separator' ? '|' : e.id)));

describe('copy out in the office shell', () => {
  it('names every marked item, inside a marked submenu too', () => {
    expect([...copyOutIds(CATALOGUE)].sort()).toEqual(['docx', 'make-a-copy', 'odt', 'print']);
    expect(copiesOut({ kind: 'separator' })).toEqual({ kind: 'separator' });
  });

  it('leaves a marked entry undrawn and unbound while the session may not copy out, and alone while it may', () => {
    expect(ids(visibleMenus(CATALOGUE, 'view', ACTIONS, false))).toEqual(['rename']);
    expect(ids(visibleMenus(CATALOGUE, 'view', ACTIONS))).toEqual([
      'rename',
      'make-a-copy',
      '|',
      'download',
      '|',
      'print',
    ]);
    expect(Object.keys(withoutCopyOut(ACTIONS, CATALOGUE, false))).toEqual(['rename']);
    expect(withoutCopyOut(ACTIONS, CATALOGUE, true)).toBe(ACTIONS);
  });

  it.each([
    [
      'a text document',
      textDocumentMenus('odf'),
      ['make-a-copy', 'download-odt', 'print', 'copy', 'keep-pdf-copy'],
    ],
    [
      'a spreadsheet',
      spreadsheetMenus('ods', 'en-GB'),
      ['make-a-copy', 'download-ods', 'download-csv', 'download-pdf', 'print', 'copy'],
    ],
    [
      'a PDF document',
      PDF_MENUS,
      ['make-a-copy', 'download-pdf', 'email-this-file', 'open-as-text-document', 'print', 'copy'],
    ],
  ])('marks what copies %s out', (_kind, catalogue, expected) => {
    const marked = copyOutIds(catalogue);
    for (const id of expected) expect(marked.has(id), id).toBe(true);
    expect(marked.has('rename')).toBe(false);
  });
});
