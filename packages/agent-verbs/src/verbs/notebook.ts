// reMarkable notebooks (docs/specs/020-import-export/remarkable-import.md "The CLI door", "What the CLI prints"; cli.md
// CLI93): `notebook import` reads a file, so the CLI runs it (apps/cli/src/notebook/); `notebook ls` lists the
// documents notebooks made, the Trash included, for the folder mirror; `notebook send` writes a board as a tablet PDF,
// which the CLI draws. Their `--json` answers are a contract with the
// programs that sync: fields are added, never renamed or removed.

import { z } from 'zod';
import type { NotebookDocument, RemarkableSyncedListing } from '@livedoc/api-schema';
import {
  NOTEBOOKS_ALL,
  NOTEBOOKS_QUERY,
  REMARKABLE_QUERY,
  REMARKABLE_SYNCED,
  REMARKABLE_SYNCED_MAX_DOCUMENTS,
} from '@livedoc/api-schema';
import { defineVerb } from '../define';
import { readLibraries } from '../find-documents';
import { folderChoices } from '../folders';
import { columns } from './shared';

const notebookRow = z.object({
  notebookId: z.string(),
  documentId: z.string(),
  folderId: z.string().nullable(),
  trashed: z.boolean(),
});

export const notebookLs = defineVerb({
  id: 'notebook.ls',
  summary: 'The documents made from reMarkable notebooks',
  description:
    'Lists every document of yours that a reMarkable notebook made, the Trash included, newest saved first: the notebook\u2019s id, the document\u2019s id, its folder and whether it is in the Trash.',
  behaviour: 'read',
  input: z.object({}),
  // `paths`: each folder's path by its id, for the text; --json prints the notebooks alone.
  output: z.object({
    notebooks: z.array(notebookRow),
    paths: z.record(z.string(), z.string()),
  }),
  listKey: 'notebooks',
  run: async (ctx) => {
    const [{ notebooks }, libraries] = await Promise.all([
      ctx.api.json<{ notebooks: NotebookDocument[] }>(
        `/documents?${NOTEBOOKS_QUERY}=${NOTEBOOKS_ALL}`,
      ),
      readLibraries(ctx.api),
    ]);
    ctx.log(`notebook ls ${notebooks.length}`);
    return {
      notebooks: notebooks.map((n) => ({
        notebookId: n.notebookOrigin.notebookId,
        documentId: n.documentId,
        folderId: n.folderId,
        trashed: n.inTrash,
      })),
      paths: Object.fromEntries(folderChoices(libraries).map((c) => [c.id, c.path])),
    };
  },
  text: ({ notebooks, paths }) =>
    notebooks.length
      ? notebooks.map(
          (n) =>
            `${n.notebookId}  ${n.documentId}  ${n.folderId === null ? '/' : JSON.stringify(paths[n.folderId] ?? n.folderId)}${n.trashed ? '  trashed' : ''}`,
        )
      : ['no documents made from notebooks yet: livedoc notebook import <file.rmdoc>'],
  json: ({ notebooks }) => ({ notebooks }),
  cli: {
    positionals: [],
    examples: ['livedoc notebook ls', 'livedoc notebook ls --json'],
    prints:
      '<notebookId>  <documentId>  "<path>" | /  [trashed]; --json { notebooks: [{ notebookId, documentId, folderId, trashed }] }',
  },
});

const syncedRow = z.object({
  documentId: z.string(),
  name: z.string(),
  folderId: z.string(),
  path: z.string(),
  savedAt: z.number(),
  tabCount: z.number().nullable(),
});

export const notebookSynced = defineVerb({
  id: 'notebook.synced',
  summary: 'The documents of the folders set to sync to a reMarkable tablet',
  description:
    'Lists the documents of your own folders that are set to sync to a reMarkable tablet (livedoc folder remarkable), and of every folder inside them, outside the Trash, newest saved first: the document’s id, its folder’s path, its name, when it was last saved and how many tabs it has (tab ls reads them, with their revisions). Read from one listing, so asking often wakes no document.',
  behaviour: 'read',
  input: z.object({}),
  output: z.object({ documents: z.array(syncedRow), truncated: z.boolean() }),
  listKey: 'documents',
  run: async (ctx) => {
    const [{ synced, truncated }, libraries] = await Promise.all([
      ctx.api.json<RemarkableSyncedListing>(`/documents?${REMARKABLE_QUERY}=${REMARKABLE_SYNCED}`),
      readLibraries(ctx.api),
    ]);
    const paths = new Map(folderChoices(libraries).map((c) => [c.id, c.path]));
    ctx.log(`notebook synced ${synced.length}${truncated ? ' truncated' : ''}`);
    return {
      documents: synced.map((d) => ({
        documentId: d.documentId,
        name: d.name,
        folderId: d.folderId,
        path: paths.get(d.folderId) ?? d.folderId,
        savedAt: d.savedAt,
        tabCount: d.tabCount,
      })),
      truncated,
    };
  },
  text: ({ documents, truncated }) => [
    ...(documents.length
      ? columns(
          documents.map((d) => [
            d.documentId,
            JSON.stringify(d.path),
            JSON.stringify(d.name),
            d.tabCount === null ? '?' : String(d.tabCount),
          ]),
        )
      : ['no folder syncs to reMarkable yet: livedoc folder remarkable <folder>']),
    ...(truncated
      ? [
          `more documents than this list holds: the newest ${REMARKABLE_SYNCED_MAX_DOCUMENTS} are shown`,
        ]
      : []),
  ],
  json: ({ documents, truncated }) => ({ documents, truncated }),
  cli: {
    positionals: [],
    examples: ['livedoc notebook synced', 'livedoc notebook synced --json'],
    prints:
      '<documentId>  "<path>"  "<name>"  <tabs> a line; --json { documents: [{ documentId, name, folderId, path, savedAt, tabCount }], truncated }',
  },
});

const tabRow = z.object({
  pageId: z.string(),
  tabId: z.string(),
  name: z.string(),
  action: z.enum(['created', 'replaced', 'removed', 'unchanged']),
  rev: z.number().nullable(),
});

const rule = z.object({ rule: z.string(), count: z.number() });

/** `notebook import --json` (remarkable-import.md "What the CLI prints"): the contract. */
export const notebookImportAnswer = z.object({
  target: z.enum(['notebook', 'board']),
  action: z.enum(['created', 'replaced', 'unchanged']),
  dryRun: z.boolean(),
  documentId: z.string().nullable(),
  url: z.string().nullable(),
  name: z.string(),
  notebookId: z.string(),
  notebookModifiedAt: z.number(),
  layer: z.string().nullable(),
  tabs: z.array(tabRow),
  report: z.object({
    pages: z.number(),
    landed: z.record(z.string(), z.number()),
    degraded: z.array(rule),
    skipped: z.array(rule),
    pageErrors: z.array(
      z.object({ page: z.number(), pageId: z.string(), error: z.string(), message: z.string() }),
    ),
  }),
});
export type NotebookImportAnswer = z.infer<typeof notebookImportAnswer>;

const MARK = { created: '+', replaced: '~', unchanged: '=' } as const;

export const notebookImport = defineVerb({
  id: 'notebook.import',
  summary: 'Import a reMarkable notebook (.rmdoc) as a document, or update it',
  description:
    'Reads one .rmdoc. A notebook seen before replaces the document it made, unless that was edited in LiveDoc since (exit 5: run again with --replace-edited, or --as-new); unchanged, nothing is written. A new one becomes a document, a tab per page, filed in --in (root: the top of My documents). A board\u2019s PDF from notebook send, written on, lands its notes on that board as the \u201creMarkable notes\u201d layer. Prints the document and what it did; --json the contract in remarkable-import.md.',
  behaviour: 'write',
  local: true,
  input: z
    .object({
      file: z.string().describe('The .rmdoc file'),
      name: z
        .string()
        .trim()
        .min(1)
        .optional()
        .describe('The document\u2019s name; the notebook\u2019s by default'),
      in: z.string().optional().describe('The folder a new document is filed in, or root'),
      replaceEdited: z
        .boolean()
        .optional()
        .describe('Replace even what was edited in LiveDoc since'),
      asNew: z.boolean().optional().describe('Import as a new document beside the one made before'),
      dryRun: z.boolean().optional().describe('Say what would happen; write nothing'),
    })
    .superRefine((v, issues) => {
      if (v.replaceEdited && v.asNew)
        issues.addIssue({
          code: 'custom',
          path: ['asNew'],
          message: 'takes one of --replace-edited and --as-new',
        });
    }),
  output: notebookImportAnswer,
  text: (a) => {
    const tabs = a.tabs.filter((t) => t.action !== 'removed').length;
    const where = a.dryRun ? 'dry run, nothing written' : a.url;
    return [
      `${MARK[a.action]} ${a.target} ${a.documentId ?? '(new)'} ${JSON.stringify(a.name)} · ${a.action} · ${tabs} tab${tabs === 1 ? '' : 's'} · ${where}`,
      ...a.report.pageErrors.map((e) => `page ${e.page}: ${e.message}`),
    ];
  },
  cli: {
    positionals: ['file'],
    examples: [
      'livedoc notebook import "Meeting notes.rmdoc" --json',
      'livedoc notebook import notes.rmdoc --in Notes --dry-run',
    ],
    prints:
      '<+|~|=> notebook <id> "<name>" · <action> · <n> tabs · <link>, then a line per page refused; --json the contract',
  },
});

const rectShape = z.object({ x: z.number(), y: z.number(), width: z.number(), height: z.number() });

/** `notebook send --json` (remarkable-import.md "What the CLI prints"): the contract. */
export const notebookSendAnswer = z.object({
  documentId: z.string(),
  tabId: z.string(),
  file: z.string(),
  bytes: z.number(),
  page: z.object({ width: z.number(), height: z.number() }),
  rect: rectShape,
});
export type NotebookSendAnswer = z.infer<typeof notebookSendAnswer>;

export const notebookSend = defineVerb({
  id: 'notebook.send',
  summary: 'Write a board as a PDF for the reMarkable, whose notes import back',
  description:
    'Writes one tab as a one-page portrait PDF fitted to the tablet\u2019s page, naming the board in the PDF, so a notebook import of the PDF written on lands the notes on this tab as a layer. A tab with no canvas (a text document, a sheet, a PDF) is refused. Prints the file; --json the contract in remarkable-import.md.',
  behaviour: 'read',
  local: true,
  input: z.object({
    doc: z.string().describe('A name, id prefix or LiveDoc URL'),
    tab: z.string().optional().describe('A tab name or id prefix; the first tab when omitted'),
    to: z.string().describe('The PDF file to write'),
  }),
  output: notebookSendAnswer,
  text: (a) => [
    `${a.file}  1 page · ${Math.max(1, Math.round(a.bytes / 1024))} KB · ${a.documentId} ${a.tabId}`,
  ],
  cli: {
    positionals: ['doc'],
    examples: [
      'livedoc notebook send "Roadmap" --to roadmap.pdf',
      'livedoc notebook send 8f0c2d1e --tab "Q3" --to /tmp/q3.pdf --json',
    ],
    prints: '<file>  1 page · <n> KB · <documentId> <tabId>; --json the contract',
  },
});
