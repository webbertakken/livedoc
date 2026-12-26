// docs/specs/029-sheets/plan-links.md "Reading a sheet from another document": a spreadsheet in This Browser answers a
// dashboard from this browser's store, its values worked out, with no request.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { sheetFromJson, workbookEngine, type SheetJson } from '@livedoc/sheets';
import { fetchWorkbookLink } from '../api/workbook-link';
import { createSpreadsheet } from '../spreadsheet/create-spreadsheet';
import { workbookSheetLayout } from '@livedoc/sheets';
import { __setOfflineBackend, offlineGetRecord } from './offline-store';
import { memBackend } from './offline-test-utils';
import { offlineTrashDocument } from './offline-trash';

const asked = vi.fn();
beforeEach(() => {
  __setOfflineBackend(memBackend());
  vi.stubGlobal('fetch', asked);
});
afterEach(() => {
  __setOfflineBackend(null);
  vi.unstubAllGlobals();
});

it('answers the sheets, the sheet’s values and its version, and denies one in the Trash', async () => {
  const layout = workbookSheetLayout();
  const cells: SheetJson['cells'] = [{ r: layout.rows[0]!, c: layout.cols[0]!, i: { n: 21 } }];
  const id = await createSpreadsheet('me', {
    name: 'Budget',
    sheet: { id: 'sheetOne1', title: 'Costs', layout, cells },
    place: {},
    where: 'browser',
  });
  const read = await fetchWorkbookLink('me', id, 'sheetOne1', null);
  if (read.kind !== 'read' || 'unchanged' in read.body) throw new Error('no read');
  expect(read.body).toMatchObject({
    name: 'Budget',
    sheets: [{ id: 'sheetOne1', title: 'Costs' }],
  });
  const shown = workbookEngine(
    [sheetFromJson(read.body.sheet!)],
    (await offlineGetRecord(id))!.workbook!,
  );
  expect(shown.sheet('sheetOne1')).toBeTruthy();
  expect(JSON.stringify(read.body.sheet!.cells)).toContain('21');
  const { version } = read.body;
  expect(await fetchWorkbookLink('me', id, 'sheetOne1', version)).toEqual({
    kind: 'read',
    body: { unchanged: true, version },
  });
  await offlineTrashDocument(id, Date.now());
  expect(await fetchWorkbookLink('me', id, 'sheetOne1', null)).toEqual({ kind: 'denied' });
  expect(asked).not.toHaveBeenCalled();
});
