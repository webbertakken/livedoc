// settings.md "Create a New Form": "Untitled Form", one Form tab with a blank form answering into the new sheet, filed
// where a copy is filed.
import { describe, expect, it } from 'vitest';
import { readForm } from '@livedoc/forms';
import { makeSheetId } from '@livedoc/sheets';

const SPREADSHEET = crypto.randomUUID();
const SHEET = makeSheetId();
import { newFormDocument } from './new-form-document';

describe('newFormDocument', () => {
  it('holds one Form tab whose blank form answers into the new sheet', () => {
    const doc = newFormDocument(
      { documentId: 'F', tabId: 'ft' },
      { documentId: SPREADSHEET, sheetId: SHEET },
      'folder',
      () => 0,
    );
    expect(doc).toMatchObject({ id: 'F', name: 'Untitled Form', folderId: 'folder' });
    const [tab] = doc.tabs;
    expect(tab).toMatchObject({ id: 'ft', name: 'Untitled Form', kind: 'form', opensIn: 'plan' });
    expect(readForm(tab!.form)).toEqual({
      v: 1,
      heading: 'Untitled Form',
      sections: [{ id: 's-000000', title: '', questions: [] }],
      sheet: { documentId: SPREADSHEET, sheetId: SHEET },
      starter: 'blank',
    });
  });

  it('files at the root of My Documents with no copy folder', () => {
    expect(
      newFormDocument(
        { documentId: 'F', tabId: 'ft' },
        { documentId: SPREADSHEET, sheetId: SHEET },
        null,
      ).folderId,
    ).toBeNull();
  });
});
