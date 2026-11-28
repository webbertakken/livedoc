// docs/specs/013-workspace/explorer-file-drop.md "What a drop takes": a file is told by its extension.
import { describe, expect, it } from 'vitest';
import { dropKindOf } from './drop-kind';

describe('dropKindOf', () => {
  it.each(['Report.pdf', 'SCAN.PDF'])('takes %s as a PDF', (name) => {
    expect(dropKindOf(name)).toBe('pdf');
  });

  it.each(['a.ods', 'a.fods', 'a.xlsx', 'a.csv', 'a.TSV'])('takes %s as a spreadsheet', (name) => {
    expect(dropKindOf(name)).toBe('spreadsheet');
  });

  it.each([
    'a.odt',
    'a.fodt',
    'a.ott',
    'a.docx',
    'a.dotx',
    'a.docm',
    'a.txt',
    'a.md',
    'a.markdown',
    'a.html',
    'a.htm',
    'a.RTF',
  ])('takes %s as a text document', (name) => {
    expect(dropKindOf(name)).toBe('text-document');
  });

  it.each(['photo.png', 'archive.zip', 'README', '.env', 'a.pdf.exe', ''])(
    'takes %j as nothing it can open',
    (name) => {
      expect(dropKindOf(name)).toBeNull();
    },
  );
});
