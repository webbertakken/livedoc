// A form's responses spreadsheet for agents (docs/specs/030-forms/forms.md "Agents", D580-D582): a spreadsheet named by
// `spreadsheetId`, read before the draft so its sheet is named without a read of its own; a new one, made as
// create_spreadsheet makes one under the ids the draft gave it; the form connected to it before the form is written
// (docs/specs/029-sheets/plan-links.md "Form responses", D506); and the old connection taken back when the form moves.
import { ApiError, type ApiClient } from '@livedoc/api-client';
import type { DocumentResponse } from '@livedoc/api-schema';
import {
  isSpreadsheetSheet,
  RESPONSES_SHEET_NAME,
  responsesSpreadsheetName,
  type FormDefinition,
} from '@livedoc/forms';
import { apiRefusalOf } from '../plan/api-refusal';
import { createSpreadsheet } from '../sheets/create-spreadsheet';
import { readSheetsState } from '../sheets/sheet-state';
import type { RespondsToInput } from './form-draft';
import { refuse, type FormRefusal } from './form-names';
import type { SpreadsheetRef } from './form-world';

type Client = 'mcp' | 'cli';

// Where a draft's responses go in a spreadsheet: one to make under these ids, or one that is there.
export interface ResponsesSpreadsheet {
  documentId: string;
  sheetId: string;
  make: boolean;
}

// The builder's words for a spreadsheet that could not be made, or one the person may not edit.
export const SPREADSHEET_NOT_MADE = 'The spreadsheet couldn’t be made. Try again.';
export const SPREADSHEET_NOT_EDITABLE =
  'Responses can only go to a spreadsheet you can edit. Choose another, or make a new one.';

const docPath = (id: string) => `/documents/${encodeURIComponent(id)}`;
const linkPath = (id: string, query = '') =>
  `${docPath(id)}/workbook/link${query ? `?${query}` : ''}`;

// --- Reading ----------------------------------------------------------------------------------------------------

async function readSpreadsheet(
  api: ApiClient,
  documentId: string,
): Promise<SpreadsheetRef | FormRefusal> {
  const [{ document }, state] = await Promise.all([
    api.json<DocumentResponse>(docPath(documentId)),
    readSheetsState(api, documentId),
  ]);
  if (!state.workbook)
    return refuse(
      'not_spreadsheet',
      `"${document.name}" is no spreadsheet: name a spreadsheet's id, or leave spreadsheetId out for a new one.`,
    );
  const order = new Map(document.tabs.map((t) => [t.id, t.orderIndex]));
  const rank = (tabId: string) => order.get(tabId) ?? 0;
  const sheets = state.sheets
    .filter((s) => s.layout.hidden !== true)
    .sort((a, b) => rank(a.tabId) - rank(b.tabId))
    .map((s) => ({ sheetId: s.id, title: s.title }));
  return { documentId, name: document.name, sheets };
}

// Every spreadsheet the calls' responsesTo name, read once each; the first that is none refuses the call.
export async function spreadsheetsNamed(
  api: ApiClient,
  given: readonly (RespondsToInput | undefined)[],
): Promise<Map<string, SpreadsheetRef> | FormRefusal> {
  const ids = [...new Set(given.flatMap((r) => (r?.spreadsheetId ? [r.spreadsheetId] : [])))];
  const read = await Promise.all(ids.map((id) => readSpreadsheet(api, id)));
  const out = new Map<string, SpreadsheetRef>();
  for (const r of read) {
    if ('ok' in r) return r;
    out.set(r.documentId, r);
  }
  return out;
}

// A spreadsheet's sheet by its name (case aside) or id, else its first visible one.
export function resolveSpreadsheetSheet(
  spreadsheet: SpreadsheetRef,
  ref: string | undefined,
): { ok: true; sheet: SpreadsheetRef['sheets'][number] } | FormRefusal {
  const wanted = ref?.trim().toLowerCase();
  const sheet = wanted
    ? spreadsheet.sheets.find((s) => s.sheetId === ref || s.title.toLowerCase() === wanted)
    : spreadsheet.sheets[0];
  if (sheet) return { ok: true, sheet };
  const names = spreadsheet.sheets.map((s) => `"${s.title}"`).join(', ');
  return refuse(
    'sheet_unknown',
    wanted
      ? `"${spreadsheet.name}" has no sheet "${ref}". Sheets: ${names || 'none'}.`
      : `"${spreadsheet.name}" has no sheet to show: name another spreadsheet, or none for a new one.`,
  );
}

// --- Writing ----------------------------------------------------------------------------------------------------

// The folder a new responses spreadsheet is filed in (D580): the form document's own folder, when it is a person's.
async function folderOf(api: ApiClient, formDocumentId: string | null): Promise<string | null> {
  if (!formDocumentId) return null;
  const { document } = await api.json<DocumentResponse>(docPath(formDocumentId));
  return document.teamId === null ? document.folderId : null;
}

// The draft's new spreadsheet, made under its ids: in the form's folder, else (a folder the api will not file into
// for this person) where create_spreadsheet files one.
export async function makeResponsesSpreadsheet(
  api: ApiClient,
  to: ResponsesSpreadsheet,
  heading: string,
  formDocumentId: string | null,
  client: Client,
): Promise<FormRefusal | null> {
  const folderId = await folderOf(api, formDocumentId);
  const input = {
    name: responsesSpreadsheetName(heading),
    documentId: to.documentId,
    sheets: [{ name: RESPONSES_SHEET_NAME, id: to.sheetId }],
  };
  let made = await createSpreadsheet(api, folderId ? { ...input, folderId } : input, client);
  if (!made.ok && folderId && made.code === 'folder_not_found') {
    console.info('[forms] form.spreadsheet.folder_refused', { client });
    made = await createSpreadsheet(api, input, client);
  }
  if (made.ok) return null;
  console.warn('[forms] form.spreadsheet.not_made', { code: made.code, client });
  return refuse('spreadsheet_not_made', `${SPREADSHEET_NOT_MADE} (${made.message})`);
}

// A document made by this call (a spreadsheet, a form's own document), binned when what follows it fails, so nothing
// half-made is left behind.
export async function binDocument(api: ApiClient, documentId: string): Promise<void> {
  await api
    .json(docPath(documentId), { method: 'DELETE' })
    .catch((e: unknown) =>
      console.warn('[forms] form.spreadsheet.unbinned', { reason: String(e) }),
    );
}

// The form connected to its sheet, by the person's own access to both. A spreadsheet made for it is binned when the
// connection is refused.
export async function connectResponses(
  api: ApiClient,
  to: ResponsesSpreadsheet,
  form: { documentId: string; tabId: string },
): Promise<FormRefusal | null> {
  try {
    await api.json(linkPath(to.documentId), {
      method: 'POST',
      body: JSON.stringify({ document: form.documentId, tab: form.tabId, sheet: to.sheetId }),
    });
    console.info('[forms] form.spreadsheet.connected', { made: to.make });
    return null;
  } catch (err) {
    const refusal = apiRefusalOf(err);
    if (!refusal) throw err;
    console.warn('[forms] form.spreadsheet.connect_refused', { code: refusal.code });
    if (to.make) {
      await binDocument(api, to.documentId);
      return refuse('spreadsheet_not_made', `${SPREADSHEET_NOT_MADE} (${refusal.message})`);
    }
    return err instanceof ApiError && err.status === 403
      ? refuse('spreadsheet_not_editable', SPREADSHEET_NOT_EDITABLE)
      : { ok: false, ...refusal };
  }
}

// A form's connection to a spreadsheet taken back (D582): the old one once the form names another spreadsheet or a
// board, or a new one when the form could not be written. A miss is said, never fatal: each response checks the form.
export async function takeBackConnection(
  api: ApiClient,
  spreadsheetId: string,
  form: { documentId: string; tabId: string },
): Promise<string | null> {
  const query = new URLSearchParams({ document: form.documentId, tab: form.tabId }).toString();
  try {
    await api.json(linkPath(spreadsheetId, query), { method: 'DELETE' });
    console.info('[forms] form.spreadsheet.unlinked', {});
    return null;
  } catch (err) {
    console.warn('[forms] form.spreadsheet.unlink_failed', { reason: String(err) });
    return `its old spreadsheet still lists the form until it is unlinked there (Unlink Form)`;
  }
}

// The spreadsheet a form leaves when it is written so: its old one, when it named another document's sheet before.
export function spreadsheetLeft(
  before: FormDefinition | null,
  after: FormDefinition,
): string | null {
  const from = before?.sheet;
  if (!isSpreadsheetSheet(from)) return null;
  const to = after.sheet;
  return isSpreadsheetSheet(to) && to.documentId === from.documentId ? null : from.documentId;
}

// The draft's spreadsheet ready for the form: made (when new, filed beside the form's document) and connected.
export async function placeResponses(
  api: ApiClient,
  to: ResponsesSpreadsheet,
  heading: string,
  form: { documentId: string; tabId: string },
  client: Client,
): Promise<FormRefusal | null> {
  if (to.make) {
    const refused = await makeResponsesSpreadsheet(api, to, heading, form.documentId, client);
    if (refused) return refused;
  }
  return connectResponses(api, to, form);
}

// What placeResponses did, undone when the form could not be written: a made spreadsheet binned, a connection to an
// existing one taken back unless the form was connected to that spreadsheet already.
export async function unplaceResponses(
  api: ApiClient,
  to: ResponsesSpreadsheet,
  form: { documentId: string; tabId: string },
  before: FormDefinition | null,
): Promise<void> {
  if (to.make) return binDocument(api, to.documentId);
  const had = before?.sheet;
  if (isSpreadsheetSheet(had) && had.documentId === to.documentId) return;
  await takeBackConnection(api, to.documentId, form);
}
