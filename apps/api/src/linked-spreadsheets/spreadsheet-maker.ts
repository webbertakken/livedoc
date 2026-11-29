// A spreadsheet the api makes for a document and links from it (docs/specs/029-sheets/templates.md "Agents
// elsewhere"): a spreadsheet template an agent lands on a tab, one among other tabs of a create, and a companion
// template's sheet. Made as the editor makes one: by the one who asked, through the same create every document takes,
// in the document's folder when they own it (defaultCopyFolder), else their default folder for a spreadsheet. Its id
// is keyed by who asked, the document, the tab and the template, so a retry finds the one made before rather than
// making a second (D523). Made first; when what links it then fails, `discard` removes what this maker made.
import { creationIntentOf, defaultCopyFolder } from '@livedoc/api-schema';
import { linkSpreadsheet, type Tab } from '@livedoc/document';
import { SHEET_TEMPLATES, WorkbookRecord, type SheetTemplateId } from '@livedoc/sheets';
import { spreadsheetSheetOf } from '@livedoc/templates/spreadsheet-template-seed';
import { getDocument, getTrashedDocumentMeta, listFoldersByOwner, trashDocument } from '../db';
import { purgeDocuments } from '../db/trash';
import type { DocumentDTO } from '../types';
import type { RouteContext } from '../routes/context';
import { handleDocumentCollection } from '../routes/document-collection-route';

/** What to make: the sheet template it starts from (none: a blank one), for the host's tab `tabId`, named `name`. */
export type SpreadsheetAsk = {
  tabId: string;
  template?: SheetTemplateId | undefined;
  name: string;
};

/** A spreadsheet made (or found from an earlier try) for the host: its id and name. */
export type MadeSpreadsheet = { documentId: string; name: string };

/** Why none was made: the create's own refusal, passed on to the one who asked. */
export type SpreadsheetRefusal = { status: number; body: unknown };

export type SpreadsheetMaker = {
  make: (ask: SpreadsheetAsk) => Promise<MadeSpreadsheet | SpreadsheetRefusal>;
  // Removes every spreadsheet this maker made (never one found from an earlier try), for a link that failed.
  discard: (why: string) => Promise<void>;
};

/** The host as the maker reads it: who owns it, and where it is filed. */
export type SpreadsheetHost = Pick<DocumentDTO, 'id' | 'ownerId' | 'teamId' | 'folderId'>;

// The locale and time zone of a spreadsheet the api makes from a template (D522).
const TEMPLATE_WORKBOOK = { locale: 'en-GB', timeZone: 'UTC' } as const;

/** The spreadsheet's keyed id: the same for the same asker, document, tab and template (D523). */
export async function spreadsheetKey(
  actor: string,
  hostId: string,
  ask: Pick<SpreadsheetAsk, 'tabId' | 'template'>,
): Promise<string> {
  const text = [actor, hostId, ask.tabId, ask.template ?? 'blank'].join('\n');
  const digest = new Uint8Array(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)),
  );
  const hex = [...digest.slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

// The name of a blank spreadsheet, as the editor names one.
const UNTITLED_SPREADSHEET = 'Untitled spreadsheet';

/** The sheet template's own name (none: a blank one's), which names a spreadsheet made on a tab with none of its own. */
export function sheetTemplateName(template: SheetTemplateId | undefined): string {
  return SHEET_TEMPLATES.find((t) => t.id === template)?.name ?? UNTITLED_SPREADSHEET;
}

/** What a keyed spreadsheet holds when made: its tabs (sheet tabs), its sheets and its workbook. */
export type SpreadsheetContent = { tabs: Tab[]; sheets: unknown[]; workbook: WorkbookRecord };

/** A keyed spreadsheet to make: for whom, from which host, under which key, named, filled, logged under `tag`. */
export type KeyedSpreadsheetAsk = {
  host: SpreadsheetHost;
  actor: string;
  key: Pick<SpreadsheetAsk, 'tabId' | 'template'>;
  name: string;
  // What it holds, built only when it is made; a refusal when it cannot be.
  content: () => SpreadsheetContent | SpreadsheetRefusal;
  tag: string;
};

/** A keyed spreadsheet made, or the one an earlier try made (`found`). */
export type KeyedSpreadsheet = MadeSpreadsheet & { found: boolean };

// The id to make it under: the keyed one, unless that one is someone else's or in the Trash.
async function idFor(
  ctx: RouteContext,
  ask: KeyedSpreadsheetAsk,
): Promise<{ id: string; found: boolean }> {
  const where = { documentId: ask.host.id };
  const key = await spreadsheetKey(ask.actor, ask.host.id, ask.key);
  const live = await getDocument(ctx.env, key);
  if (live && live.ownerId === ask.actor && live.workbook != null) return { id: key, found: true };
  if (!live && !(await getTrashedDocumentMeta(ctx.env, key))) return { id: key, found: false };
  console.info(`${ask.tag} spreadsheet.key_taken`, { ...where, trashed: !live });
  return { id: crypto.randomUUID(), found: false };
}

/**
 * The spreadsheet made under its keyed id (D523) through the create every document takes, as `actor`, in the host's
 * folder when they own it, else their default folder for one; or the one an earlier try made; or the create's refusal.
 */
export async function makeKeyedSpreadsheet(
  ctx: RouteContext,
  ask: KeyedSpreadsheetAsk,
): Promise<KeyedSpreadsheet | SpreadsheetRefusal> {
  const { host, actor, tag } = ask;
  const where = { documentId: host.id };
  const { id, found } = await idFor(ctx, ask);
  if (found) {
    console.info(`${tag} spreadsheet.found`, { ...where, template: ask.key.template });
    return { documentId: id, name: ask.name, found: true };
  }
  const content = ask.content();
  if ('status' in content) return content;
  const folderId = defaultCopyFolder({
    isOwner: actor === host.ownerId,
    teamId: host.teamId,
    folderId: host.folderId,
    folders: actor === host.ownerId ? await listFoldersByOwner(ctx.env, actor) : [],
  });
  const body = {
    id,
    name: ask.name,
    ...content,
    ...(folderId === null ? { intent: creationIntentOf(content.tabs[0]) } : { folderId }),
  };
  const url = new URL('/api/documents', ctx.url);
  const res = await handleDocumentCollection({
    ...ctx,
    url,
    segments: ['api', 'documents'],
    request: new Request(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  });
  if (res.status !== 201) {
    console.warn(`${tag} spreadsheet.make_failed`, { ...where, status: res.status });
    return { status: res.status, body: await res.json().catch(() => ({ error: 'failed' })) };
  }
  console.info(`${tag} spreadsheet.made`, {
    ...where,
    template: ask.key.template,
    inFolder: folderId !== null,
  });
  return { documentId: id, name: ask.name, found: false };
}

export function spreadsheetMaker(
  ctx: RouteContext,
  host: SpreadsheetHost,
  actor: string,
): SpreadsheetMaker {
  const made: string[] = [];
  const where = { documentId: host.id };

  async function make(ask: SpreadsheetAsk): Promise<MadeSpreadsheet | SpreadsheetRefusal> {
    const out = await makeKeyedSpreadsheet(ctx, {
      host,
      actor,
      key: ask,
      name: ask.name,
      tag: '[templates]',
      content: () => {
        const tabId = crypto.randomUUID();
        const sheet = spreadsheetSheetOf(ask.template, tabId, Date.now());
        if (!sheet) {
          console.warn('[templates] spreadsheet.unreadable', { ...where, template: ask.template });
          return { status: 500, body: { error: 'template_unreadable', template: ask.template } };
        }
        const tab: Tab = { id: tabId, name: sheet.title, kind: 'sheet', elements: [] };
        return { tabs: [tab], sheets: [sheet], workbook: WorkbookRecord.create(TEMPLATE_WORKBOOK) };
      },
    });
    if (isRefusal(out)) return out;
    if (!out.found) made.push(out.documentId);
    return { documentId: out.documentId, name: out.name };
  }

  async function discard(why: string): Promise<void> {
    if (made.length === 0) return;
    const ids = made.splice(0);
    console.warn('[templates] spreadsheet.link_failed', { ...where, why, count: ids.length });
    const now = Date.now();
    for (const id of ids) await trashDocument(ctx.env, id, now);
    await purgeDocuments(ctx.env, ids);
  }

  return { make, discard };
}

/**
 * `tabs` with each asked spreadsheet made and linked from its tab, in order (linkSpreadsheet: an empty tab becomes its
 * Dashboard, a drawing gains one after it), or the first refusal.
 */
export async function linkAsked(
  tabs: Tab[],
  asks: readonly SpreadsheetAsk[],
  maker: SpreadsheetMaker,
): Promise<Tab[] | SpreadsheetRefusal> {
  let linked = tabs;
  for (const ask of asks) {
    const made = await maker.make(ask);
    if (isRefusal(made)) return made;
    linked =
      linkSpreadsheet(linked, { tabId: ask.tabId }, made, () => crypto.randomUUID())?.tabs ??
      linked;
  }
  return linked;
}

/** Whether `out` is a refusal rather than a spreadsheet. */
export function isRefusal(out: MadeSpreadsheet | SpreadsheetRefusal): out is SpreadsheetRefusal {
  return 'status' in out;
}
