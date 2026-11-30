// Tools › Create a New Form's document (docs/specs/029-sheets/settings.md "Create a New Form"): "Untitled Form", one
// Form tab holding a blank form (030-forms/forms.md "Starting a form") whose responses go to the spreadsheet's new
// sheet, filed where Make a Copy files a copy (null: the root of My Documents).
import type { Tab } from '@livedoc/document';
import { FORM_VERSION, newFormPartId, UNTITLED_FORM, type FormDefinition } from '@livedoc/forms';

/** The new sheet's name before its number: "Form Responses 1", the lowest number no sheet's name takes. */
export const RESPONSES_SHEET_BASE = 'Form Responses';

export type NewFormIds = { documentId: string; tabId: string };

/** The document to create: its id, name, one Form tab and its folder. */
export function newFormDocument(
  ids: NewFormIds,
  responses: { documentId: string; sheetId: string },
  folderId: string | null,
  random: () => number = Math.random,
): { id: string; name: string; tabs: Tab[]; folderId: string | null } {
  const form: FormDefinition = {
    v: FORM_VERSION,
    heading: UNTITLED_FORM,
    sections: [{ id: newFormPartId('s', random), title: '', questions: [] }],
    sheet: { documentId: responses.documentId, sheetId: responses.sheetId },
    starter: 'blank',
  };
  const tab: Tab = {
    id: ids.tabId,
    name: UNTITLED_FORM,
    kind: 'form',
    opensIn: 'plan',
    elements: [],
    form,
  };
  return { id: ids.documentId, name: UNTITLED_FORM, tabs: [tab], folderId };
}
