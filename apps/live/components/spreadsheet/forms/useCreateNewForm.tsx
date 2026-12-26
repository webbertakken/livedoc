'use client';

// Tools › Create a New Form (docs/specs/029-sheets/settings.md "Create a New Form"): an Editor's, bound by the title
// row for one alone. The form's document is made, then its sheet "Form Responses N" after the last, then the two
// connected (D506), so its responses land there from the first; the form opens in a browser tab reserved at the press
// (D583). A step that fails takes back what the steps before it made (D584). The sheet is no undo step (D588). In
// This Browser no form can connect, so the item is dimmed and says why (D585).
import { useMemo, useRef } from 'react';
import { makeSheetId, SheetName, type WorkbookRecord } from '@livedoc/sheets';
import { useToast } from '@/hooks/ui/useToast';
import { useLatest } from '@/hooks/ui/useLatest';
import { apiDeleteDocument } from '@/lib/api-client';
import type { WorkbookScope } from '@/lib/api/workbook';
import { connectFormToSheet } from '@/lib/api/workbook-link';
import { openBlankTab } from '@/lib/browser-tab';
import { debugLog } from '@/lib/debug-log';
import { makeDocument } from '@/lib/new-document/make-document';
import { saveLocationBeside } from '@/lib/new-document/new-document-location';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { newFormDocument, RESPONSES_SHEET_BASE } from '@/lib/spreadsheet/new-form-document';
import { track } from '@/lib/telemetry';
import type { SheetBarChanges, SheetIds } from '../sheet-bar-actions';
import { VERSION_HISTORY_LOCAL_NOTE } from '../version-history/useSpreadsheetVersionHistory';

/** The Tools menu's item. */
export const CREATE_A_NEW_FORM = 'create-a-new-form';
/** The copy (default copy, D583, D584, D585). */
export const NEW_FORM_LOCAL_HINT = 'Sync this spreadsheet to connect a form.';
export const FORM_MADE = 'Form made.';
export const FORM_NOT_MADE = 'The form couldn’t be made. Try again.';

type Deps = {
  scope: WorkbookScope;
  /** A spreadsheet in This Browser, to which no form can connect. */
  local: boolean;
  /** The sheet bar's changes, an Editor's; null for anyone else, and the item is absent. */
  bar: Pick<SheetBarChanges, 'add' | 'withdraw'> | null;
  /** The sheets' names now, for the new sheet's number. */
  sheetNames: () => readonly string[];
  /** Where the form's document is filed: as a copy is (null: Documents). */
  copyFolderId: string | null;
  /** The workbook record the connection answers, so the sheet's tab wears the form mark at once. */
  onWorkbook: ((workbook: WorkbookRecord) => void) | undefined;
};

const formUrl = (documentId: string) => `${window.location.origin}/document/${documentId}`;

// The sheet placed, or refused (already said by the sheet bar).
const placeSheet = (bar: NonNullable<Deps['bar']>, name: string, ids: SheetIds) =>
  new Promise<boolean>((resolve) =>
    bar.add('end', {
      name,
      ids,
      step: false,
      onPlaced: () => resolve(true),
      onRefused: () => resolve(false),
    }),
  );

export function useCreateNewForm(deps: Deps): OfficeActions {
  const latest = useLatest(deps);
  const toast = useToast();
  const making = useRef(false);
  const { local, bar } = deps;

  return useMemo<OfficeActions>(() => {
    if (!bar) return {};
    if (local)
      return {
        [CREATE_A_NEW_FORM]: {
          run: () => {},
          disabled: true,
          note: VERSION_HISTORY_LOCAL_NOTE,
          hint: NEW_FORM_LOCAL_HINT,
        },
      };

    const make = async () => {
      const { scope, sheetNames, copyFolderId, onWorkbook } = latest.current;
      const { ownerId, documentId: spreadsheetId } = scope;
      const tab = openBlankTab();
      const form = { documentId: crypto.randomUUID(), tabId: crypto.randomUUID() };
      const sheet = { tabId: crypto.randomUUID(), sheetId: makeSheetId() };
      const name = SheetName.numbered(RESPONSES_SHEET_BASE, sheetNames());
      const binForm = () =>
        apiDeleteDocument(ownerId, form.documentId).catch((e: unknown) =>
          console.warn('[spreadsheet] new-form.unbinned', { reason: String(e) }),
        );
      const fail = (step: string, error?: unknown) => {
        console.warn(`[spreadsheet] new-form.refused ${step}`, { error: String(error) });
        tab?.close();
        toast.error(FORM_NOT_MADE);
      };

      try {
        await makeDocument(
          ownerId,
          newFormDocument(
            form,
            { documentId: spreadsheetId, sheetId: sheet.sheetId },
            copyFolderId,
          ),
          await saveLocationBeside(spreadsheetId),
        );
      } catch (error) {
        return fail('document', error);
      }
      if (!(await placeSheet(bar, name, sheet))) {
        await binForm();
        return fail('sheet');
      }
      try {
        const answer = await connectFormToSheet(ownerId, spreadsheetId, {
          ...form,
          sheetId: sheet.sheetId,
        });
        onWorkbook?.(answer.workbook);
      } catch (error) {
        await Promise.all([
          binForm(),
          bar
            .withdraw(sheet)
            .catch((e: unknown) =>
              console.warn('[spreadsheet] new-form.unwithdrawn', { reason: String(e) }),
            ),
        ]);
        return fail('connect', error);
      }
      track('Spreadsheet', 'Created', 'Form');
      debugLog('[spreadsheet] new-form made', { sheet: name, reserved: tab !== null });
      const url = formUrl(form.documentId);
      if (tab) tab.location.href = url;
      else
        toast.action({
          key: `new-form-${form.documentId}`,
          message: FORM_MADE,
          actions: [{ label: 'Open Form', onSelect: () => window.open(url, '_blank', 'noopener') }],
        });
    };

    return {
      [CREATE_A_NEW_FORM]: {
        run: () => {
          if (making.current) return;
          making.current = true;
          void make().finally(() => {
            making.current = false;
          });
        },
      },
    };
  }, [bar, local, latest, toast]);
}
