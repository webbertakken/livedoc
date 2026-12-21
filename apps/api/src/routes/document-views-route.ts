// Document views over REST (docs/specs/024-agents/document-views.md "Where views are made";
//): `?view=` on the tab GET and on the document GET, answered after the same gate and
// redaction as the plain read, as text or (`json=1`) as JSON.
import {
  DOCUMENT_VIEW_NAMES,
  INVALID_VIEW_VALUE_ERROR,
  isTabViewName,
  isViewDoor,
  LINT_VIEW_NAME,
  STORM_VIEW_NAME,
  tabEtag,
  TAB_VIEW_NAMES,
  UNKNOWN_VIEW_ERROR,
  VIEW_PARAMETERS,
  VIEW_QUERY,
  VIEW_REQUIRED,
  type DocumentViewName,
  type TabViewName,
  type ViewDoor,
  type ViewQueryParameter,
} from '@livedoc/api-schema';
import { formatLintReport, lintTab } from '@livedoc/diagram-lint';
import { lintLog } from '../changesets/lint';
import { isEventStormingTab, isKnownElement } from '@livedoc/document';
import {
  formatStormView,
  readBoard,
  readDeclined,
  readLanePlan,
  readSuggestedChanges,
  readSuggestions,
} from '@livedoc/storm-reading';
import {
  FIND_QUERY_MAX_LENGTH,
  headerFactsOf,
  OVERVIEW_TAB_BATCH,
  overviewView,
  REF_INPUT_MAX_LENGTH,
  renderView,
  SELECTED_REF,
  VIEW_BUDGET_MAX,
  VIEW_SLOW_MS,
  type OverviewTabInput,
  type ViewRequest,
} from '@livedoc/document-views';
import { personTagFor } from '../person-tag';
import { readRoomSelections } from '../room-client';
import { getTab, tabBodiesInOrder } from '../db/tabs';
import { json, textPlain } from '../responses';
import { reportServerEvent } from '../server-telemetry';
import type { DocumentDTO, TabDTO, DocumentEnv } from '../types';
import { gateParticipate, type DocumentRouteContext } from './context';
import { answerTextDocumentView } from './text-document-views-route';
import { withLiveRevision } from '../live-tabs/live-tab-revision';
import { answerWorkbookView } from './workbook-views-route';

// The longest `range` a cells view takes: any A1 range on the grid's limits, with room to spare.
const VIEW_RANGE_MAX_LENGTH = 40;

export type ParsedView = { request: ViewRequest; json: boolean };
// `view=lint` (docs/specs/024-agents/diagram-lint.md): answered by the lint, not by `renderView`.
type ParsedLintView = { lint: true; json: boolean };
// `view=storm` (docs/specs/021-event-storming/board-reading.md "Output"): answered by the board reading.
type ParsedStormView = { storm: true; json: boolean };

type Scope = 'tab' | 'document';

const FLAG_PARAMETERS: ReadonlySet<string> = new Set(['json', 'coarse', 'style', 'all', 'lines']);
const QUERY_PARAMETERS: ReadonlySet<string> = new Set(Object.keys(VIEW_QUERY));

function viewsLog(
  level: 'info' | 'warn',
  fingerprint: string,
  fields: Record<string, unknown>,
): void {
  if (level === 'warn') console.warn(fingerprint, fields);
  else console.info(fingerprint, fields);
}

/** What the tab's views say of a PDF tab: its views are read at its own door. */
export const PDF_TAB_VIEWS_ELSEWHERE =
  'a PDF tab is read through its own views: GET /api/documents/:id/pdf-documents/:tabId/view?view=<name>, livedoc pdf view, or read_pdf';

function refuse(parameter: string, error: string, message: string): Response {
  viewsLog('info', '[views] invalid request', { parameter, error });
  return json({ error, message }, { status: 400 });
}

function unknownView(view: string, scope: Scope): Response {
  const names = scope === 'tab' ? TAB_VIEW_NAMES : DOCUMENT_VIEW_NAMES;
  const message =
    view === 'diff'
      ? 'diff is computed by the CLI: livedoc tab diff'
      : view === LINT_VIEW_NAME
        ? 'the lint is a tab view: GET …/tabs/:tabId?view=lint'
        : `view takes ${names.join(', ')} here`;
  return refuse('view', UNKNOWN_VIEW_ERROR, message);
}

// The view a request asks for, a 400 naming what is wrong, or null for the plain read.
// `view=lint` and `view=storm` take only `json=1`.
function parseJsonOnlyQuery(
  query: URLSearchParams,
  view: typeof LINT_VIEW_NAME | typeof STORM_VIEW_NAME,
): { json: boolean } | Response {
  for (const parameter of new Set(query.keys())) {
    if (parameter !== VIEW_QUERY.view && parameter !== VIEW_QUERY.json)
      return refuse(
        parameter,
        INVALID_VIEW_VALUE_ERROR,
        `${parameter} does not apply to view ${view}`,
      );
  }
  const jsonFlag = query.get(VIEW_QUERY.json);
  if (jsonFlag !== null && jsonFlag !== '1')
    return refuse('json', INVALID_VIEW_VALUE_ERROR, 'json takes 1');
  return { json: jsonFlag === '1' };
}

// The lint is a tab view only.
export function parseViewQuery(url: URL, scope: 'document'): ParsedView | Response | null;
export function parseViewQuery(
  url: URL,
  scope: 'tab',
): ParsedView | ParsedLintView | ParsedStormView | Response | null;
export function parseViewQuery(
  url: URL,
  scope: Scope,
): ParsedView | ParsedLintView | ParsedStormView | Response | null {
  const query = url.searchParams;
  const view = query.get(VIEW_QUERY.view);
  if (view === null) return null;
  if (scope === 'tab' && (view === LINT_VIEW_NAME || view === STORM_VIEW_NAME)) {
    const parsed = parseJsonOnlyQuery(query, view);
    if (parsed instanceof Response) return parsed;
    return view === LINT_VIEW_NAME ? { lint: true, ...parsed } : { storm: true, ...parsed };
  }
  const tabView = isTabViewName(view);
  if (scope === 'tab' ? !tabView : view !== 'overview') return unknownView(view, scope);
  const name = tabView ? view : 'overview';
  const allowed = VIEW_PARAMETERS[name];
  for (const parameter of new Set(query.keys())) {
    if (!QUERY_PARAMETERS.has(parameter) || !allowed.some((p) => p === parameter)) {
      return refuse(
        parameter,
        INVALID_VIEW_VALUE_ERROR,
        `${parameter} does not apply to view ${name}`,
      );
    }
    if (FLAG_PARAMETERS.has(parameter) && query.get(parameter) !== '1') {
      return refuse(parameter, INVALID_VIEW_VALUE_ERROR, `${parameter} takes 1`);
    }
  }
  const budgetText = query.get(VIEW_QUERY.budget);
  const budget = budgetText === null ? undefined : Number(budgetText);
  if (
    budget !== undefined &&
    !(Number.isInteger(budget) && budget >= 1 && budget <= VIEW_BUDGET_MAX)
  ) {
    return refuse(
      'budget',
      INVALID_VIEW_VALUE_ERROR,
      `budget takes a whole number from 1 to ${VIEW_BUDGET_MAX}`,
    );
  }
  const doorText = query.get(VIEW_QUERY.door) ?? 'cli';
  if (!isViewDoor(doorText))
    return refuse('door', INVALID_VIEW_VALUE_ERROR, 'door takes cli or mcp');
  const door: ViewDoor = doorText;
  for (const parameter of [VIEW_QUERY.only, VIEW_QUERY.ref] as const) {
    const value = query.get(parameter);
    if (value !== null && (value === '' || value.length > REF_INPUT_MAX_LENGTH)) {
      return refuse(
        parameter,
        INVALID_VIEW_VALUE_ERROR,
        `${parameter} takes a ref of 1 to ${REF_INPUT_MAX_LENGTH} characters`,
      );
    }
  }
  const range = query.get(VIEW_QUERY.range);
  if (range !== null && (range === '' || range.length > VIEW_RANGE_MAX_LENGTH)) {
    return refuse(
      'range',
      INVALID_VIEW_VALUE_ERROR,
      `range takes an A1 cell or range, or paragraph numbers, of 1 to ${VIEW_RANGE_MAX_LENGTH} characters`,
    );
  }
  const q = query.get(VIEW_QUERY.q);
  if (q !== null && (q === '' || Array.from(q).length > FIND_QUERY_MAX_LENGTH)) {
    return refuse(
      'q',
      INVALID_VIEW_VALUE_ERROR,
      `q takes 1 to ${FIND_QUERY_MAX_LENGTH} characters`,
    );
  }
  const required = tabView ? VIEW_REQUIRED[view] : undefined;
  if (required !== undefined && query.get(required) === null) {
    return refuse(required, INVALID_VIEW_VALUE_ERROR, `view ${name} needs ${required}`);
  }
  const flag = (p: ViewQueryParameter) => (query.get(p) === '1' ? true : undefined);
  const request: ViewRequest = {
    // An overview request rides the same shape; answerOverview reads only its budget and door.
    view: tabView ? view : 'outline',
    budget,
    door,
    only: query.get(VIEW_QUERY.only) ?? undefined,
    ref: query.get(VIEW_QUERY.ref) ?? undefined,
    q: q ?? undefined,
    range: query.get(VIEW_QUERY.range) ?? undefined,
    coarse: flag('coarse'),
    style: flag('style'),
    all: flag('all'),
    lines: flag('lines'),
  };
  return { request, json: flag('json') === true };
}

const TITLE_CASE: Record<
  DocumentViewName | TabViewName | typeof LINT_VIEW_NAME | typeof STORM_VIEW_NAME,
  string
> = {
  lint: 'Lint',
  storm: 'Storm',
  overview: 'Overview',
  outline: 'Outline',
  graph: 'Graph',
  layout: 'Layout',
  comments: 'Comments',
  show: 'Show',
  find: 'Find',
  cells: 'Cells',
  text: 'Text',
  structure: 'Structure',
};

function countViewed(
  ctx: DocumentRouteContext,
  view: DocumentViewName | TabViewName | typeof LINT_VIEW_NAME | typeof STORM_VIEW_NAME,
): void {
  const { env } = ctx;
  ctx.waitUntil?.(reportServerEvent(env, 'Agent', 'Viewed', TITLE_CASE[view]));
}

function logUnknownKinds(tab: TabDTO): void {
  const unknown = new Map<string, number>();
  for (const el of tab.elements) {
    if (isKnownElement(el)) continue;
    const name =
      el.type === 'shape' ? `shape:${String(Reflect.get(el, 'shape'))}` : String(el.type);
    unknown.set(name, (unknown.get(name) ?? 0) + 1);
  }
  if (unknown.size > 0)
    viewsLog('info', '[views] unknown kinds', { tab: tab.id, ...Object.fromEntries(unknown) });
}

// The lint of a tab (docs/specs/024-agents/diagram-lint.md "Where it runs"), as text or (`json=1`) the
// report. A lint that throws answers 500 with `lint unavailable` and logs `[lint] failed` (LN23).
function answerLintView(
  ctx: DocumentRouteContext,
  parsed: ParsedLintView,
  document: DocumentDTO,
  tab: TabDTO,
): Response {
  let report;
  try {
    report = lintTab(tab, { log: lintLog({ documentId: document.id, tabId: tab.id }) });
  } catch (err) {
    console.error('[lint] failed', { where: 'view', tab: tab.id, error: String(err) });
    return json({ error: 'lint_failed', message: 'lint unavailable' }, { status: 500 });
  }
  countViewed(ctx, LINT_VIEW_NAME);
  const headers = { ETag: tabEtag(tab.rev) };
  return parsed.json ? json(report, { headers }) : textPlain(formatLintReport(report), { headers });
}

// `view=storm`: an Event Storming board's reading, its gaps, its open suggestions, suggested changes and lane plan, and
// what was declined (docs/specs/021-event-storming/board-reading.md "Output"). Any other tab is refused: it has no
// notation to read.
function answerStormView(
  ctx: DocumentRouteContext,
  parsed: ParsedStormView,
  document: DocumentDTO,
  tab: TabDTO,
): Response {
  if (!isEventStormingTab(tab)) {
    viewsLog('info', '[storm] refused', { code: 'not_event_storming', tab: tab.id });
    return json(
      { error: 'not_event_storming', message: 'the storm view reads an Event Storming board' },
      { status: 400 },
    );
  }
  const started = Date.now();
  const reading = readBoard(tab, { documentId: document.id });
  const suggestions = readSuggestions(tab);
  const changes = readSuggestedChanges(tab);
  const plan = readLanePlan(tab);
  const declined = readDeclined(tab);
  viewsLog('info', '[storm] view', {
    doc: document.id,
    tab: tab.id,
    notes: reading.notes.length,
    gaps: reading.gaps.length,
    suggestions: suggestions.length,
    changes: changes.length,
    plan: plan ? 1 : 0,
    declined: declined.length,
    ms: Date.now() - started,
  });
  countViewed(ctx, STORM_VIEW_NAME);
  const headers = { ETag: tabEtag(tab.rev) };
  return parsed.json
    ? json({ reading, suggestions, changes, plan, declined, rev: tab.rev }, { headers })
    : textPlain(formatStormView(reading, suggestions, { changes, plan, declined }).join('\n'), {
        headers,
      });
}

// What the caller has selected on the tab now, for `show selected` only: the `mine` selections
// of the room, as the changeset submit reads them; null when the room could not answer. No other view asks.
async function ownerSelection(
  ctx: DocumentRouteContext,
  request: ViewRequest,
  documentId: string,
  tabId: string,
  owner: string,
): Promise<readonly string[] | null | undefined> {
  if (request.view !== 'show' || request.ref !== SELECTED_REF) return undefined;
  const selections = await readRoomSelections(
    ctx.env,
    documentId,
    tabId,
    await personTagFor(documentId, owner),
    'views',
  );
  const selected = selections?.filter((s) => s.mine).flatMap((s) => s.elementIds) ?? null;
  viewsLog('info', '[views] selection', {
    doc: documentId,
    tab: tabId,
    read: selected !== null,
    count: selected?.length ?? 0,
  });
  return selected;
}

// A tab view, after the tab GET's gate and redaction; `owner` is the caller the GET resolved.
export async function answerTabView(
  ctx: DocumentRouteContext,
  parsed: ParsedView | ParsedLintView | ParsedStormView,
  document: DocumentDTO,
  tab: TabDTO,
  owner: string,
  // The caller's grant: its tab scope, and its role (a Viewer reads a text document through their copy).
  grant: { role: string; tabScope: string | null } | null = null,
): Promise<Response> {
  const tabScope = grant?.tabScope ?? null;
  // A live tab answers its live revision (kinds-outside-the-canvas.md "The revision").
  tab = await withLiveRevision(ctx.env, tab);
  // A PDF tab's views are its own (docs/specs/035-pdf-documents/agents.md "What a view reads").
  if (tab.kind === 'pdf') return refuse('view', INVALID_VIEW_VALUE_ERROR, PDF_TAB_VIEWS_ELSEWHERE);
  if ('lint' in parsed) return answerLintView(ctx, parsed, document, tab);
  if ('storm' in parsed) return answerStormView(ctx, parsed, document, tab);
  // A spreadsheet's cells view counts each cell's open comment threads for whoever may comment (029 review.md "Agents",
  // D655): asked only then.
  const comments = () =>
    gateParticipate(
      ctx,
      document.id,
      document.ownerId,
      document.teamId ?? null,
      tabScope ?? undefined,
    );
  const sheet = await answerWorkbookView(
    ctx,
    parsed.request,
    parsed.json,
    document,
    tab,
    tabScope,
    comments,
  );
  if (sheet) {
    if (sheet.response.ok) countViewed(ctx, sheet.view);
    return sheet.response;
  }
  const writing = await answerTextDocumentView(
    ctx.env,
    parsed.request,
    parsed.json,
    document,
    tab,
    grant?.role === 'view',
  );
  if (writing) {
    if (writing.response.ok) countViewed(ctx, writing.view);
    return writing.response;
  }
  const selected = await ownerSelection(ctx, parsed.request, document.id, tab.id, owner);
  const started = Date.now();
  const rendered = renderView(parsed.request, tab, {
    rev: tab.rev,
    tabIds: document.tabs.map((t) => t.id),
    selected,
  });
  if (!rendered.ok) {
    const { refusal } = rendered;
    if (refusal.error === INVALID_VIEW_VALUE_ERROR) {
      return refuse('only', INVALID_VIEW_VALUE_ERROR, refusal.message);
    }
    viewsLog('info', '[views] ref refused', {
      error: refusal.error,
      stale: refusal.stale,
      candidates: refusal.candidates.length,
    });
    return json(refusal, { status: refusal.error === 'target_not_found' ? 404 : 400 });
  }
  const ms = Date.now() - started;
  const fields = {
    doc: document.id,
    tab: tab.id,
    elements: rendered.elements,
    chars: rendered.text.length,
    ms,
  };
  viewsLog('info', `[views] rendered ${rendered.view}`, fields);
  if (parsed.request.budget !== undefined && rendered.fit.state !== 'full') {
    viewsLog('info', `[views] budget ${rendered.view}`, {
      budget: parsed.request.budget,
      estimate: rendered.fit.estimate,
      state: rendered.fit.state,
    });
  }
  if (ms > VIEW_SLOW_MS)
    viewsLog('warn', `[views] slow ${rendered.view}`, { ms, elements: rendered.elements });
  logUnknownKinds(tab);
  countViewed(ctx, rendered.view);
  const headers = { ETag: tabEtag(tab.rev) };
  return parsed.json ? json(rendered.json, { headers }) : textPlain(rendered.text, { headers });
}

async function inScopeFacts(env: DocumentEnv, document: DocumentDTO, tabScope: string | null) {
  const tabIds = document.tabs.map((t) => t.id);
  const facts = new Map<string, ReturnType<typeof headerFactsOf>>();
  let batches = 0;
  const take = async (tabs: readonly TabDTO[]) => {
    for (const tab of tabs) {
      // A live tab's revision is its live one (kinds-outside-the-canvas.md "The revision").
      const { rev } = await withLiveRevision(env, tab);
      facts.set(tab.id, headerFactsOf(tab, { rev, tabIds }));
    }
  };
  if (tabScope !== null) {
    // Its tab, and that tab's drawing tabs, which a link to it reaches (tab-scoped-share-links.md "Drawing tabs").
    const ids = [
      tabScope,
      ...document.tabs.filter((t) => t.drawingOf === tabScope && !t.outOfScope).map((t) => t.id),
    ];
    for (const id of ids) {
      const tab = await getTab(env, document.id, id);
      if (tab) await take([tab]);
    }
    batches = ids.length;
    return { facts, batches };
  }
  for (let offset = 0; ; offset += OVERVIEW_TAB_BATCH) {
    const page = await tabBodiesInOrder(env, document.id, offset, OVERVIEW_TAB_BATCH);
    batches++;
    await take(page);
    if (page.length < OVERVIEW_TAB_BATCH) return { facts, batches };
  }
}

// The document overview, after the document GET's gate and scope redaction: in-scope tab bodies are
// read a batch at a time and reduced to their header facts; out-of-scope tabs are never read.
export async function answerOverview(
  ctx: DocumentRouteContext,
  parsed: ParsedView,
  document: DocumentDTO,
  tabScope: string | null,
): Promise<Response> {
  const started = Date.now();
  const { facts, batches } = await inScopeFacts(ctx.env, document, tabScope);
  const tabs: OverviewTabInput[] = document.tabs.flatMap((summary): OverviewTabInput[] => {
    // A drawing tab out of scope is no tab of its own to name (E29).
    if (summary.outOfScope) return summary.drawingOf ? [] : [{ id: summary.id, outOfScope: true }];
    const tabFacts = facts.get(summary.id);
    if (tabFacts === undefined) return [];
    return [
      {
        id: summary.id,
        outOfScope: false,
        facts: tabFacts,
        ...(summary.drawingOf ? { drawingOf: summary.drawingOf } : {}),
      },
    ];
  });
  const result = overviewView(document, tabs, {
    now: Date.now(),
    budget: parsed.request.budget,
    door: parsed.request.door,
  });
  viewsLog('info', '[views] overview', {
    doc: document.id,
    tabs: tabs.length,
    batches,
    ms: Date.now() - started,
  });
  countViewed(ctx, 'overview');
  return parsed.json ? json(result.json) : textPlain(result.text);
}
