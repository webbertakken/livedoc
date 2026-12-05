// The tab verbs that read (docs/specs/015-api/cli.md "Commands"): the tabs of a document, a view of one, and
// its lint, as the api serves them.

import { z } from 'zod';
import { revOfEtag, TAB_VIEW_NAMES, type LintReport } from '@livedoc/api-schema';
import { formatLintReport } from '@livedoc/diagram-lint';
import { readPlainTab, recordCopy, type ReadCopy } from '../copies';
import { DEFAULT_TAB_KIND } from '@livedoc/document';
import { defineVerb, type VerbContext } from '../define';
import { isDrawableTabKind } from '../drawable-tab';
import { shortestUniquePrefixes } from '../refs';
import { columns, documentOf, tabOf, tabPath } from './shared';

const tabFlag = z
  .string()
  .optional()
  .describe('A tab name or id prefix; the first tab when omitted');

// A document's tabs as `tab ls` lists them: in order, numbered from 1, each with the shortest unique ref. The CLI
// lists a pull file's tabs with it too.
export function tabListOf(tabs: readonly { id: string; name: string; orderIndex: number }[]) {
  const ordered = [...tabs].sort((a, b) => a.orderIndex - b.orderIndex);
  const refs = shortestUniquePrefixes(ordered.map((t) => t.id));
  return ordered.map((t, i) => ({ index: i + 1, ref: refs.get(t.id)!, id: t.id, name: t.name }));
}

// `tab ls`'s tabs with what a sync program reads (docs/specs/020-import-export/remarkable-import.md "What a sync reads",
// CLI97): the tab's revision (null from an api that predates it), its kind, and whether `notebook send` can draw it.
function tabDetailsOf(
  tabs: readonly {
    id: string;
    name: string;
    orderIndex: number;
    rev?: number;
    kind?: string;
  }[],
) {
  const kinds = new Map(tabs.map((t) => [t.id, t.kind ?? DEFAULT_TAB_KIND]));
  const revs = new Map(tabs.map((t) => [t.id, typeof t.rev === 'number' ? t.rev : null]));
  return tabListOf(tabs).map((t) => ({
    ...t,
    rev: revs.get(t.id)!,
    kind: kinds.get(t.id)!,
    drawable: isDrawableTabKind(kinds.get(t.id)!),
  }));
}

export const tabLs = defineVerb({
  id: 'tab.ls',
  summary: "The document's tabs",
  description:
    'Lists the tabs of a document in order: position, ref and name; with --json also the tab’s revision, its kind and whether it can be sent to a tablet.',
  behaviour: 'read',
  input: z.object({ doc: z.string().describe('A name, id prefix or LiveDoc URL') }),
  output: z.object({
    tabs: z.array(
      z.object({
        index: z.number(),
        ref: z.string(),
        id: z.string(),
        name: z.string(),
        rev: z.number().nullable(),
        kind: z.string(),
        drawable: z.boolean(),
      }),
    ),
  }),
  listKey: 'tabs',
  run: async (ctx, { doc }) => {
    const document = await documentOf(ctx, doc);
    return { tabs: tabDetailsOf(document.tabs) };
  },
  text: ({ tabs }) =>
    tabs.length
      ? columns(tabs.map((t) => [String(t.index), t.ref, JSON.stringify(t.name)]))
      : ['no tabs'],
  quiet: ({ tabs }) => tabs.map((t) => t.ref),
  cli: {
    positionals: ['doc'],
    examples: ['livedoc tab ls "Auth flow"', 'livedoc tab ls 3f9c -q'],
    prints:
      'one tab a line: position, ref, name; --json { tabs: [{ index, ref, id, name, rev, kind, drawable }] }',
  },
});

// A view the api serves, as text or (with --json) its JSON.
const viewOutput = z.object({ text: z.string().optional(), json: z.unknown().optional() });

const viewQuery = (params: Record<string, string | number | boolean | undefined>) =>
  Object.entries(params)
    .filter(([, value]) => value !== undefined && value !== false)
    .map(([key, value]) => `${key}=${encodeURIComponent(value === true ? '1' : String(value))}`)
    .join('&');

// The plain tab read beside a view becomes a read copy when both name the same revision; a read that raced a write
// is repeated once, and kept only if it then agrees (CLI24).
async function keepCopyOf(
  ctx: VerbContext,
  documentId: string,
  tabId: string,
  viewRev: number | null,
  plain: ReadCopy | null,
): Promise<void> {
  if (!ctx.copies || viewRev === null) return;
  const agreed = plain?.rev === viewRev ? plain : await readPlainTab(ctx, documentId, tabId);
  if (agreed?.rev !== viewRev) {
    ctx.log(`copy skipped ${documentId}/${tabId} view rev ${viewRev}`);
    return;
  }
  await ctx.copies.record(documentId, tabId, agreed);
  ctx.log(`copy recorded ${documentId}/${tabId} rev ${agreed.rev}`);
}

export const tabView = defineVerb({
  id: 'tab.view',
  summary: 'A view of a tab; the outline by default',
  description:
    'Prints a view of a tab as the api renders it: outline (default; a spreadsheet’s workbook), graph, layout, comments, show (needs --ref), find (needs --text), pages, cells (a spreadsheet’s sheet), text or structure (a text document).',
  behaviour: 'read',
  input: z.object({
    doc: z.string().describe('A name, id prefix or LiveDoc URL'),
    tab: tabFlag,
    view: z.enum(TAB_VIEW_NAMES).default('outline').describe('The view; outline by default'),
    ref: z.string().optional().describe('show: the element by ref, or selected'),
    text: z.string().optional().describe('find: the text to look for'),
    range: z.string().optional().describe('cells: an A1 range; text: paragraphs, like 40..60'),
    lines: z.boolean().optional().describe('text: ¶<n> before each paragraph'),
    budget: z.coerce
      .number()
      .int()
      .min(1)
      .optional()
      .describe('Fit the view to about this many tokens'),
    only: z
      .string()
      .optional()
      .describe('outline, layout: an element and what nests in it; text: a document tab'),
    coarse: z.boolean().optional().describe('layout: rows instead of geometry'),
    style: z.boolean().optional().describe('outline: add style attributes'),
    all: z.boolean().optional().describe('comments: include resolved threads'),
    json: z.boolean().optional().describe('The view as JSON'),
    raw: z.boolean().optional().describe('The plain tab as stored, as JSON, instead of a view'),
  }),
  output: viewOutput,
  run: async (ctx, input) => {
    const { document, tab } = await tabOf(ctx, input.doc, input.tab);
    const query = viewQuery({
      view: input.view,
      ref: input.ref,
      q: input.text,
      range: input.range,
      lines: input.lines,
      budget: input.budget,
      only: input.only,
      coarse: input.coarse,
      style: input.style,
      all: input.all,
      json: input.json,
    });
    if (input.raw) {
      const copy = await recordCopy(ctx, document.id, tab.id);
      const plain = copy ?? (await readPlainTab(ctx, document.id, tab.id));
      return { json: plain?.tab ?? null };
    }
    const path = `${tabPath(document.id, tab.id)}?${query}`;
    const [view, plain] = await Promise.all([
      ctx.api.text(path),
      ctx.copies ? readPlainTab(ctx, document.id, tab.id) : null,
    ]);
    await keepCopyOf(ctx, document.id, tab.id, revOfEtag(view.etag), plain);
    return input.json ? { json: JSON.parse(view.body) as unknown } : { text: view.body };
  },
  text: ({ text, json }) => [text ?? JSON.stringify(json)],
  json: (output) => output.json ?? { text: output.text },
  cli: {
    positionals: ['doc'],
    examples: [
      'livedoc tab view "Auth flow"',
      'livedoc tab view "Model costs" --view cells --range A1:D20',
    ],
    prints: 'the view as the api serves it',
  },
});

export const tabLint = defineVerb({
  id: 'tab.lint',
  summary: 'The diagram lint: what is wrong with how the tab is drawn',
  description:
    'Prints the diagram lint of a tab: a summary line, then one finding a line, each ending with a fix as edit operations. Exits 1 when a finding is an error.',
  behaviour: 'read',
  input: z.object({
    doc: z.string().describe('A name, id prefix or LiveDoc URL'),
    tab: tabFlag,
  }),
  output: z.object({ findings: z.array(z.unknown()), errors: z.number(), text: z.string() }),
  listKey: 'findings',
  run: async (ctx, input) => {
    const { document, tab } = await tabOf(ctx, input.doc, input.tab);
    const report = await ctx.api.json<LintReport>(
      `${tabPath(document.id, tab.id)}?view=lint&json=1`,
    );
    return {
      findings: report.findings,
      errors: report.counts.error,
      text: formatLintReport(report),
    };
  },
  text: ({ text }) => [text],
  exitCode: ({ errors }) => (errors > 0 ? 1 : 0),
  cli: {
    positionals: ['doc'],
    examples: ['livedoc tab lint "Auth flow"', 'livedoc tab lint 3f9c --tab Overview'],
    prints: 'the lint summary line, then one finding a line',
  },
});
