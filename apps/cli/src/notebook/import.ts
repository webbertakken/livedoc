// `notebook import` (docs/specs/020-import-export/remarkable-import.md "The CLI door", "Importing again", "What the CLI
// prints"): a `.rmdoc` from this computer read and landed as the editor lands it, then a new document made, or the one
// it made before replaced page by page through changesets, the `PUT` of its origin last. Nothing written under
// `--dry-run`; a document edited in LiveDoc since is refused by name (exit 5) unless `--replace-edited`.
import {
  editedSinceImportCopy,
  landNotebook,
  notebookReport,
  readNotebook,
  RM_REJECTION_COPY,
  type RmLandedPage,
  type RmNotebook,
} from '@livedoc/remarkable';
import { PACKAGE_MAX_BYTES } from '@livedoc/office-packages';
import {
  folderChoices,
  readLibraries,
  resolveFolderRef,
  ROOT_FOLDER,
  VerbRefusal,
  type NotebookImportAnswer,
  type VerbContext,
} from '@livedoc/agent-verbs';
import { ApiError } from '@livedoc/api-client';
import {
  isDocumentDate,
  NOTEBOOK_QUERY,
  type ChangesetResponse,
  type NotebookDocument,
  type NotebookOrigin,
  type NotebookOriginPage,
  type TabSummary,
} from '@livedoc/api-schema';
import type { CliIo } from '../io';
import { planNotebookReplace, type CurrentTab, type ImportStep } from './plan';

export type NotebookImportInput = {
  file: string;
  name?: string;
  in?: string;
  replaceEdited?: boolean;
  asNew?: boolean;
  dryRun?: boolean;
};

type TabRow = NotebookImportAnswer['tabs'][number];

// What a changeset says in a document's history.
const SUMMARY = 'reMarkable import';
const EDITED_HINT = 'run again with --replace-edited, or --as-new';

const refuse = (status: number, code: string, message: string, hint: string) =>
  new VerbRefusal({ status, code, message, hint });

async function readFile(io: CliIo, file: string): Promise<Uint8Array<ArrayBuffer>> {
  const path = file.startsWith('/') ? file : `${io.cwd}/${file}`;
  const size = await io.files.size(path);
  if (size !== null && size > PACKAGE_MAX_BYTES)
    throw refuse(
      400,
      'notebook-too-big',
      RM_REJECTION_COPY['notebook-too-big'],
      'a notebook of up to 100 MB imports',
    );
  const bytes = size === null ? null : await io.files.readBytes(path);
  if (!bytes)
    throw refuse(404, 'file_not_found', `No file ${file}.`, 'give the path of a .rmdoc file');
  return bytes;
}

// The notebook's dates as the api takes them: a modified date always (the origin needs one), created no later.
function datesOf(notebook: RmNotebook, now: number) {
  const valid = (ms: number | undefined) => (isDocumentDate(ms, now) ? ms : undefined);
  const modifiedAt = valid(notebook.modifiedAt) ?? valid(notebook.createdAt) ?? now;
  const createdAt = Math.min(valid(notebook.createdAt) ?? modifiedAt, modifiedAt);
  return { createdAt, modifiedAt };
}

const docPath = (id: string) => `/documents/${encodeURIComponent(id)}`;

async function post(ctx: VerbContext, path: string, body: unknown): Promise<ChangesetResponse> {
  return ctx.api.json<ChangesetResponse>(path, { method: 'POST', body: JSON.stringify(body) });
}

// The document a notebook made before, newest first, unless --as-new.
async function previousOf(ctx: VerbContext, notebookId: string): Promise<NotebookDocument | null> {
  const { notebooks } = await ctx.api.json<{ notebooks: NotebookDocument[] }>(
    `/documents?${NOTEBOOK_QUERY}=${encodeURIComponent(notebookId)}`,
  );
  return notebooks[0] ?? null;
}

// The tabs the origin names, as they are now: a tab gone reads as missing.
async function currentTabs(
  ctx: VerbContext,
  previous: NotebookDocument,
  tabs: readonly TabSummary[],
) {
  const listed = new Map(tabs.map((t) => [t.id, t]));
  const current: CurrentTab[] = [];
  for (const page of previous.notebookOrigin.pages) {
    if (!listed.has(page.tabId)) continue;
    const { tab } = await ctx.api.json<{ tab: { name: string; rev: number } }>(
      `${docPath(previous.documentId)}/tabs/${encodeURIComponent(page.tabId)}`,
    );
    current.push({ id: page.tabId, name: tab.name, rev: tab.rev });
  }
  return current;
}

function editedRefusal(tabs: readonly { tabId: string; name: string }[]): VerbRefusal {
  return new VerbRefusal({
    status: 409,
    code: 'edited-since-import',
    message: editedSinceImportCopy(tabs.map((t) => t.name)),
    lines: tabs.map((t) => `${t.tabId} ${t.name}`),
    hint: EDITED_HINT,
  });
}

// One step written, answering its tab's row; a tab written since its base is edited since (a race with a person).
async function write(ctx: VerbContext, documentId: string, step: ImportStep): Promise<TabRow> {
  const changesets = (tabId: string) =>
    `${docPath(documentId)}/tabs/${encodeURIComponent(tabId)}/changesets`;
  const row = { pageId: step.pageId, tabId: step.tabId, name: step.name };
  switch (step.kind) {
    case 'keep':
      return { ...row, action: 'unchanged', rev: step.rev };
    case 'remove': {
      const res = await ctx.api.fetch(
        `${docPath(documentId)}/tabs/${encodeURIComponent(step.tabId)}`,
        {
          method: 'DELETE',
        },
      );
      if (!res.ok) throw new ApiError(res.status, await res.text());
      return { ...row, action: 'removed', rev: null };
    }
    case 'create': {
      const { tab } = step;
      const made = await post(ctx, changesets(step.tabId), {
        replace: {
          elements: tab.elements,
          layout: 'preserve',
          name: step.name,
          opensIn: tab.opensIn,
          backgroundPattern: tab.backgroundPattern,
        },
        summary: SUMMARY,
      });
      return { ...row, action: 'created', rev: made.changeset!.rev };
    }
    case 'replace': {
      let rev: number;
      try {
        const made = await post(ctx, changesets(step.tabId), {
          replace: { elements: step.tab.elements, layout: 'preserve' },
          ...(step.baseRev === null ? {} : { base: { rev: step.baseRev }, strict: true }),
          summary: SUMMARY,
        });
        rev = made.changeset!.rev;
      } catch (err) {
        if (err instanceof ApiError && (err.status === 409 || err.status === 412))
          throw editedRefusal([{ tabId: step.tabId, name: step.name }]);
        throw err;
      }
      if (step.rename) {
        const { tab } = await ctx.api.json<{ tab: { rev: number } }>(
          `${docPath(documentId)}/tabs/${encodeURIComponent(step.tabId)}/name`,
          { method: 'PUT', body: JSON.stringify({ name: step.rename }) },
        );
        rev = tab.rev;
      }
      return { ...row, action: 'replaced', rev };
    }
  }
}

const stepAction = {
  keep: 'unchanged',
  remove: 'removed',
  create: 'created',
  replace: 'replaced',
} as const;

async function replaceDocument(
  ctx: VerbContext,
  input: NotebookImportInput,
  o: {
    notebook: RmNotebook;
    pages: RmLandedPage[];
    modifiedAt: number;
    previous: NotebookDocument;
  },
): Promise<Pick<NotebookImportAnswer, 'action' | 'tabs' | 'name'>> {
  const { previous, notebook } = o;
  const { document } = await ctx.api.json<{ document: { name: string; tabs: TabSummary[] } }>(
    docPath(previous.documentId),
  );
  const current = await currentTabs(ctx, previous, document.tabs);
  const plan = planNotebookReplace({
    pages: o.pages,
    modifiedAt: o.modifiedAt,
    origin: previous.notebookOrigin,
    current,
    replaceEdited: input.replaceEdited === true,
    newId: ctx.newId,
  });
  if (plan.kind === 'edited') throw editedRefusal(plan.tabs);
  if (plan.kind === 'unchanged') {
    const names = new Map(document.tabs.map((t) => [t.id, t.name]));
    return {
      action: 'unchanged',
      name: document.name,
      tabs: previous.notebookOrigin.pages.flatMap((p) => {
        const name = names.get(p.tabId);
        return name === undefined
          ? []
          : [{ pageId: p.pageId, tabId: p.tabId, name, action: 'unchanged' as const, rev: p.rev }];
      }),
    };
  }
  const name = input.name ?? notebook.name;
  if (input.dryRun)
    return {
      action: 'replaced',
      name,
      tabs: plan.steps.map((s) => ({
        pageId: s.pageId,
        tabId: s.tabId,
        name: s.name,
        action: stepAction[s.kind],
        rev: null,
      })),
    };
  const tabs: TabRow[] = [];
  for (const step of plan.steps) tabs.push(await write(ctx, previous.documentId, step));
  // The commit point (remarkable-import.md "Notebook origin"): the name, the page order, then the tabs the person
  // added, each in its folder, and the revisions the changesets left.
  const pageTabs = tabs.filter((t) => t.action !== 'removed').map((t) => t.tabId);
  const others = document.tabs.filter((t) => !tabs.some((r) => r.tabId === t.id));
  const folders = new Map(document.tabs.map((t) => [t.id, t.folder]));
  const order = [...pageTabs, ...others.map((t) => t.id)].map((id) =>
    folders.get(id) ? { id, folder: folders.get(id)! } : { id },
  );
  const origin: Omit<NotebookOrigin, 'syncedAt'> = {
    notebookId: notebook.id,
    modifiedAt: o.modifiedAt,
    pages: tabs
      .filter((t) => t.action !== 'removed')
      .map((t): NotebookOriginPage => ({ pageId: t.pageId, tabId: t.tabId, rev: t.rev! })),
  };
  await ctx.api.json(docPath(previous.documentId), {
    method: 'PUT',
    body: JSON.stringify({ name, tabs: order, notebookOrigin: origin }),
  });
  return { action: 'replaced', name, tabs };
}

async function createDocument(
  ctx: VerbContext,
  input: NotebookImportInput,
  o: { notebook: RmNotebook; pages: RmLandedPage[]; modifiedAt: number; createdAt: number },
): Promise<{ documentId: string | null; tabs: TabRow[]; name: string }> {
  const name = input.name ?? o.notebook.name;
  const landed = o.pages.flatMap((p) =>
    p.ok ? [{ pageId: p.pageId, tab: p.tab, id: ctx.newId() }] : [],
  );
  // A created tab starts at revision 1 (agent-changesets.md CS2).
  const rev = input.dryRun ? null : 1;
  const tabs = landed.map((l) => ({
    pageId: l.pageId,
    tabId: l.id,
    name: l.tab.name,
    action: 'created' as const,
    rev,
  }));
  const folder =
    input.in === undefined
      ? undefined
      : input.in === ROOT_FOLDER
        ? null
        : resolveFolderRef(folderChoices(await readLibraries(ctx.api)), input.in, '--in');
  if (input.dryRun) return { documentId: null, tabs, name };
  const id = ctx.newId();
  await ctx.api.json(`/documents`, {
    method: 'POST',
    body: JSON.stringify({
      id,
      name,
      source: 'cli',
      createdAt: o.createdAt,
      savedAt: o.modifiedAt,
      markUsed: false,
      intent: { mode: 'draw', tabKind: 'diagram' },
      ...(folder === undefined ? {} : { folderId: folder?.id ?? null }),
      ...(folder?.teamId ? { teamId: folder.teamId } : {}),
      tabs: landed.map((l) => ({
        id: l.id,
        name: l.tab.name,
        opensIn: l.tab.opensIn,
        backgroundPattern: l.tab.backgroundPattern,
        elements: l.tab.elements,
        templateChosen: true,
      })),
      notebookOrigin: {
        notebookId: o.notebook.id,
        modifiedAt: o.modifiedAt,
        pages: landed.map((l) => ({ pageId: l.pageId, tabId: l.id, rev: 1 })),
      },
    }),
  });
  return { documentId: id, tabs, name };
}

export async function notebookImport(
  io: CliIo,
  ctx: VerbContext,
  input: NotebookImportInput,
): Promise<NotebookImportAnswer> {
  const read = await readNotebook(await readFile(io, input.file));
  if (!read.ok)
    throw refuse(400, read.rejection, read.message, 'livedoc notebook import <file.rmdoc>');
  const { notebook } = read;
  const pages = landNotebook(notebook, {
    mintId: ctx.newId,
    log: (message, details) => ctx.log(`${message} ${JSON.stringify(details)}`),
  });
  const first = pages[0]!;
  if (!pages.some((p) => p.ok) && !first.ok)
    throw refuse(
      400,
      first.rejection,
      first.message,
      'the notebook has no page this tablet software can read',
    );
  const { createdAt, modifiedAt } = datesOf(notebook, ctx.now());
  const previous = input.asNew ? null : await previousOf(ctx, notebook.id);
  // In the contract's order (remarkable-import.md "What the CLI prints").
  const answer = (
    action: NotebookImportAnswer['action'],
    documentId: string | null,
    name: string,
    tabs: TabRow[],
  ): NotebookImportAnswer => ({
    target: 'notebook',
    action,
    dryRun: input.dryRun === true,
    documentId,
    url: documentId === null ? null : `${ctx.host}/document/${documentId}`,
    name,
    notebookId: notebook.id,
    notebookModifiedAt: modifiedAt,
    layer: null,
    tabs,
    report: notebookReport(pages),
  });
  if (previous) {
    const done = await replaceDocument(ctx, input, { notebook, pages, modifiedAt, previous });
    ctx.log(`notebook import ${done.action} ${done.tabs.length} tabs`);
    return answer(done.action, previous.documentId, done.name, done.tabs);
  }
  const made = await createDocument(ctx, input, { notebook, pages, modifiedAt, createdAt });
  ctx.log(`notebook import created ${made.tabs.length} tabs`);
  return answer('created', made.documentId, made.name, made.tabs);
}
