// A PDF document's changesets over REST (docs/specs/035-pdf-documents/agents.md "How a changeset is written";
// docs/specs/024-agents/agent-changesets.md "A PDF document's changesets"):
//   POST /api/documents/<id>/tabs/<tabId>/changesets     submit (`?dryRun=1` answers the result lines, writes nothing)
//   GET  /api/documents/<id>/changesets/<pc_…>           one, with its result lines (as a text changeset's)
//   POST /api/documents/<id>/changesets/<pc_…>/revert    its undo step undone, as a new changeset
// The PDF reader (pdf-reader/) reads the file as a view does and applies the operations to the live changes, by a
// client of their own; the room stores and relays the update as the token's owner's, judged as a person's.
import {
  CHANGESET_SUMMARY_MAX,
  type ChangesetCounts,
  type PdfChangesetRefusal,
  type PdfChangesetResponse,
  type PdfChangesetWritten,
  type PdfRevertResponse,
} from '@livedoc/api-schema';
import { UndoSteps } from '@livedoc/live-updates';
import {
  parsePdfOps,
  PDF_UPDATE_MAX_BYTES,
  PdfLiveChanges,
  pdfThreadsAlone,
  revertPdfChangeset,
  type PdfOpError,
} from '@livedoc/pdf-documents';
import { base64OfBytes, bytesOfBase64 } from '@livedoc/text-documents';
import { adderKeyFor } from '../adder-key';
import { afterChangeset } from '../changesets/after';
import { mintPdfChangesetId } from '../changesets/changeset-id';
import { frontDoorOf } from '../changesets/front-door';
import { parseSummary } from '../changesets/request';
import { agentKeyFor } from '../changesets/room-op';
import type { Author } from '../changesets/write';
import {
  getTextChangesetParts,
  insertTextChangeset,
  type TextChangesetRecord,
} from '../db/text-changesets';
import { pdfTabToRead, type PdfAgentReadRefusal } from '../pdf-documents/pdf-agent-views';
import { keepInsertFiles, readInsertFiles, type InsertFromRefusal } from './insert-from';
import { PDF_LIVE_TAB } from '../pdf-documents/pdf-live-tab';
import { readLiveTabState } from '../live-tabs/live-tab-store';
import { forbidden, json, notFound } from '../responses';
import { askPdfReader } from '../pdf-reader/ask-reader';
import { pdfAskerOf } from '../pdf-reader/reader-time';
import { postLiveTabUpdate, relayPdfChangeset } from '../room-client';
import { authorOf } from '../routes/changesets';
import {
  deniedParticipate,
  gateEdit,
  gateParticipate,
  type DocumentRouteContext,
} from '../routes/context';
import { TAB_LOCKED_MESSAGE } from '../tab-lock';
import { isTabLocked } from '../db/locked-tabs';
import type { DocumentDTO } from '../types';

export type PdfChangesetResult = { status: number; body: unknown };

/** Every refusal of a PDF changeset by name: the operations', the file's and the room's. */
type Refusal =
  | PdfOpError
  | InsertFromRefusal
  | 'invalid_body'
  | 'invalid_value'
  | 'not_found'
  | Exclude<PdfAgentReadRefusal, 'pdf_not_found'>
  | 'stored_file_changed'
  | 'live_changes_too_large'
  | 'room_unavailable'
  | 'element_locked';

const STATUS: Readonly<Record<Refusal, number>> = {
  invalid_operation: 400,
  invalid_body: 400,
  invalid_value: 400,
  text_not_found: 422,
  text_ambiguous: 422,
  text_not_editable: 422,
  text_too_long: 413,
  document_not_found: 404,
  not_a_pdf_document: 422,
  file_too_large: 413,
  usage_exceeded: 403,
  page_not_found: 422,
  field_not_found: 422,
  field_value_invalid: 422,
  field_read_only: 422,
  ref_not_found: 422,
  signature_is_a_persons: 422,
  mark_locked: 422,
  last_page: 422,
  bookmark_not_found: 422,
  bookmark_ambiguous: 422,
  bookmark_move_invalid: 422,
  would_invalidate_signatures: 409,
  too_many_pages: 413,
  pdf_protected: 422,
  pdf_unreadable: 422,
  level_too_low: 403,
  pdf_certified: 409,
  stored_file_changed: 409,
  pdf_too_many_marks: 413,
  pdf_too_large_for_server: 413,
  live_changes_too_large: 413,
  not_found: 404,
  files_unavailable: 503,
  room_unavailable: 503,
  element_locked: 422,
  pdf_asks_too_much: 422,
  pdf_stops_reader: 422,
  pdf_reader_failed: 503,
  rate_limited: 429,
};

/** Why the PDF was not read, in words an agent acts on. */
const NOT_READ_WORDS: Readonly<Record<Exclude<PdfAgentReadRefusal, 'pdf_not_found'>, string>> = {
  pdf_too_large_for_server: 'the PDF is too large for the server to read',
  pdf_protected: 'the PDF is protected with a password',
  pdf_unreadable: 'the PDF does not open',
  pdf_asks_too_much:
    'the PDF draws or unpacks more than the server reads of one file; it opens in the browser',
  pdf_stops_reader:
    'the PDF stopped the server’s reader more than once, so it is not read here again',
  pdf_reader_failed: 'the PDF stopped the server’s reader; nothing was changed',
  rate_limited:
    'the server read PDFs for you as long as it does in a minute; try again in a minute',
  files_unavailable: 'the file is out of reach',
};

/** A refusal answered by name, logged with its fingerprint. */
function refuse(
  where: { documentId: string; tabId: string },
  error: Refusal,
  message: string,
  at: Pick<PdfChangesetRefusal, 'line' | 'operation' | 'occurrences'> = { line: 0, operation: 0 },
): PdfChangesetResult {
  console.warn(
    `[pdf] changeset refused name=${error} document=${where.documentId} tab=${where.tabId} line=${at.line}`,
  );
  const body: PdfChangesetRefusal = { error, message, ...at };
  return { status: STATUS[error], body };
}

const ADDED =
  /^(?:highlighted|underlined|struck through|noted|commented|inserted pages?|added bookmark) /;
const UNCHANGED = /^(?:already |allowing invalidating signatures$)/;

/** A PDF changeset's counts: marks, pages and bookmarks it made, and its other operations that changed something. */
export function pdfCountsOf(results: readonly string[]): ChangesetCounts {
  let added = 0;
  let changed = 0;
  for (const line of results) {
    if (ADDED.test(line)) added += 1;
    else if (!UNCHANGED.test(line)) changed += 1;
  }
  return { added, changed, removed: 0 };
}

/** The body's operations and summary, or why it is none. */
function parseBody(raw: unknown) {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw))
    return {
      ok: false as const,
      error: 'invalid_body' as const,
      message: 'expected a JSON object',
    };
  const b = raw as Record<string, unknown>;
  if (typeof b.ops !== 'string')
    return {
      ok: false as const,
      error: 'invalid_body' as const,
      message: '"ops" is the operations as text, one a line (highlight, note, comment, …)',
    };
  const summary = parseSummary(b.summary);
  if (!summary.ok)
    return summary.refused === 'too_long'
      ? {
          ok: false as const,
          error: 'invalid_value' as const,
          message: `"summary" holds at most ${CHANGESET_SUMMARY_MAX} characters`,
        }
      : {
          ok: false as const,
          error: 'invalid_body' as const,
          message: '"summary" must be a string',
        };
  return { ok: true as const, text: b.ops, summary: summary.text };
}

/** Sends the update to the room as the caller's; null when stored, else the refusal to answer. */
async function postPdfUpdate(
  ctx: DocumentRouteContext,
  where: { documentId: string; tabId: string },
  update: Uint8Array,
  sent: { edits: boolean; adderKey: string; on: string | null },
): Promise<PdfChangesetResult | null> {
  if (update.byteLength > PDF_UPDATE_MAX_BYTES)
    return refuse(
      where,
      'live_changes_too_large',
      `the change is ${update.byteLength} bytes; one change holds at most ${PDF_UPDATE_MAX_BYTES}`,
    );
  const { status, limit, name } = await postLiveTabUpdate(
    ctx.env,
    PDF_LIVE_TAB,
    where.documentId,
    where.tabId,
    update,
    { level: sent.edits ? 'edit' : 'participate', on: sent.on, adderKey: sent.adderKey },
  );
  if (status === 204) return null;
  if (status === 403)
    return refuse(
      where,
      'level_too_low',
      name === 'not_your_mark'
        ? 'the room refused a change to a mark that is not the caller’s'
        : 'the room refused a change the caller’s level does not allow',
    );
  if (status === 412)
    return refuse(
      where,
      'stored_file_changed',
      'the stored file was replaced meanwhile; read it again',
    );
  if (status === 413)
    return refuse(
      where,
      'live_changes_too_large',
      `the PDF would pass its ${limit ?? 'size'} limit`,
    );
  if (status === 404) return refuse(where, 'not_found', 'no such PDF tab');
  if (status === 423) return refuse(where, 'element_locked', TAB_LOCKED_MESSAGE);
  return refuse(where, 'room_unavailable', `the room answered ${status}`);
}

type PdfRecordInput = Omit<TextChangesetRecord, 'counts' | 'revertedBy' | 'documentTab'> & {
  results: readonly string[];
};

/** Records the changeset beside the document's others, then raises the toast in every editor. */
async function recordPdfChangeset(
  ctx: DocumentRouteContext,
  r: PdfRecordInput,
  parts: { ops: string; step: Uint8Array; threads: readonly string[] },
): Promise<PdfChangesetWritten> {
  const counts = pdfCountsOf(r.results);
  try {
    await insertTextChangeset(
      ctx.env,
      { ...r, documentTab: '', counts, revertedBy: null },
      {
        ops: parts.ops,
        results: JSON.stringify(r.results),
        step: base64OfBytes(parts.step),
        threads: JSON.stringify(parts.threads),
      },
    );
  } catch (error) {
    // The update is stored and relayed: the change stands, unrecorded, and the log says so.
    console.warn(
      `[pdf] changeset unrecorded id=${r.id} document=${r.documentId} tab=${r.tabId} error=${String(error)}`,
    );
  }
  const notice = (async () =>
    relayPdfChangeset(ctx.env, r.documentId, {
      kind: 'pdf-changeset',
      tabId: r.tabId,
      id: r.id,
      author: { name: r.authorName, color: r.authorColor },
      ...(r.tokenId ? { agentKey: await agentKeyFor(r.tokenId) } : {}),
      ...(r.summary ? { summary: r.summary } : {}),
      counts,
      ...(r.revertOf ? { revertOf: r.revertOf } : {}),
    }))();
  if (ctx.waitUntil) ctx.waitUntil(notice);
  else await notice;
  return { id: r.id, tabId: r.tabId, counts };
}

/** Applies a PDF changeset to the tab, or names why not; a dry run writes nothing. */
export async function submitPdfChangeset(
  ctx: DocumentRouteContext,
  document: DocumentDTO,
  tabId: string,
  owner: string,
  raw: unknown,
): Promise<PdfChangesetResult> {
  const started = Date.now();
  const where = { documentId: document.id, tabId };
  if (!(await gateParticipate(ctx, document.id, document.ownerId, document.teamId, tabId))) {
    const denied = await deniedParticipate(ctx, document, tabId);
    return { status: denied.status, body: await denied.json() };
  }
  const body = parseBody(raw);
  if (!body.ok) return refuse(where, body.error, body.message);
  const parsed = parsePdfOps(body.text);
  if (!parsed.ok) {
    const { ok: _, error, message, line, operation } = parsed;
    return refuse(where, error, message, { line, operation });
  }
  const [edits, author, adderKey, loaded] = await Promise.all([
    gateEdit(ctx, document.id, document.ownerId, document.teamId, tabId),
    authorOf(ctx, owner),
    adderKeyFor(document.id, owner),
    pdfTabToRead(ctx.env, document.id, tabId),
  ]);
  if (!loaded.ok)
    return loaded.refusal === 'pdf_not_found'
      ? refuse(where, 'not_found', 'no such PDF tab')
      : refuse(where, loaded.refusal, NOT_READ_WORDS[loaded.refusal]);
  const { state } = loaded.files;
  const named = PdfLiveChanges.stored(PdfLiveChanges.load([state]));
  if (named && named.blob !== loaded.blob)
    return refuse(
      where,
      'stored_file_changed',
      'the stored file was replaced meanwhile; read it again',
    );
  const asker = pdfAskerOf(ctx);
  const insertFrom = {
    env: ctx.env,
    into: { id: document.id, ownerId: document.ownerId },
    owner,
    asker,
  };
  // Only an Editor inserts pages: a Participant's insert-from is refused level_too_low below, nothing read for it.
  const inserts = edits
    ? await readInsertFiles(insertFrom, parsed.ops)
    : ({ ok: true, files: new Map(), keep: [] } as const);
  if (!inserts.ok) {
    const { ok: _, error, message, line, operation } = inserts;
    return refuse(where, error, message, { line, operation });
  }
  const tried = await askPdfReader(ctx.env, { blob: loaded.blob, asker, work: 'read' }, (reader) =>
    reader.changeset(loaded.files, {
      insertFiles: inserts.files,
      ops: parsed.ops,
      author: { key: adderKey, name: author.name, colour: author.color },
      edits,
      now: started,
    }),
  );
  if (!tried.ok) return refuse(where, tried.refusal, NOT_READ_WORDS[tried.refusal]);
  const { applied } = tried;
  if (!applied.ok) {
    const { ok: _, error, message, line, operation, occurrences } = applied;
    return refuse(where, error, message, {
      line,
      operation,
      ...(occurrences ? { occurrences: [...occurrences] } : {}),
    });
  }
  // The room judges it the same; asked here so that a dry run answers as the write would, and nothing is kept for it.
  if (
    applied.update &&
    (await isTabLocked(ctx.env, document.id, tabId)) &&
    pdfThreadsAlone([state], applied.update, loaded.blob) !== true
  )
    return refuse(where, 'element_locked', TAB_LOCKED_MESSAGE);
  const answer = (changeset: PdfChangesetWritten | null, dryRun = false): PdfChangesetResult => {
    const response: PdfChangesetResponse = {
      dryRun,
      changeset,
      results: [...applied.results],
      text: applied.results.join('\n'),
    };
    return { status: 200, body: response };
  };
  const fields = `document=${document.id} tab=${tabId} operations=${parsed.ops.length}`;
  if (ctx.url.searchParams.get('dryRun') === '1') {
    console.info(`[pdf] changeset dry-run ${fields} ms=${Date.now() - started}`);
    return answer(null, true);
  }
  if (!applied.update || !applied.step) {
    console.info(`[pdf] changeset nothing ${fields}`);
    return answer(null);
  }
  // The bakes insert-from names are kept before the room holds a page naming them.
  if (!(await keepInsertFiles(insertFrom, inserts.keep)))
    return refuse(
      where,
      'files_unavailable',
      'a PDF inserted could not be kept; nothing was changed',
    );
  const refused = await postPdfUpdate(ctx, where, applied.update, {
    edits,
    adderKey,
    on: loaded.blob,
  });
  if (refused) return refused;
  const written = await recordPdfChangeset(
    ctx,
    {
      id: mintPdfChangesetId(),
      documentId: document.id,
      tabId,
      authorId: author.id,
      authorName: author.name,
      authorColor: author.color,
      tokenId: ctx.token?.id ?? null,
      summary: body.summary,
      revertOf: null,
      createdAt: started,
      results: applied.results,
    },
    { ops: body.text, step: applied.step, threads: applied.threads },
  );
  console.info(
    `[pdf] changeset applied operations=${parsed.ops.length} id=${written.id} document=${document.id} tab=${tabId} bytes=${applied.update.byteLength} ms=${Date.now() - started}`,
  );
  if (ctx.token)
    ctx.waitUntil?.(afterChangeset.telemetry(ctx.env, 'Applied', frontDoorOf(ctx.request)));
  return answer(written);
}

/** Reverts a PDF changeset by its undo step, its threads resolved; a second revert writes nothing. */
export async function revertPdfChangesetRoute(
  ctx: DocumentRouteContext,
  document: DocumentDTO,
  record: TextChangesetRecord,
  owner: string,
): Promise<Response> {
  if (!(await gateEdit(ctx, document.id, document.ownerId, document.teamId, record.tabId)))
    return forbidden();
  const where = { documentId: document.id, tabId: record.tabId };
  const nothing = (why: string) => {
    console.info(`[pdf] changeset nothing id=${record.id} why=${why}`);
    const body: PdfRevertResponse = { changeset: null };
    return json(body);
  };
  if (record.revertedBy) return nothing(`reverted-by-${record.revertedBy}`);
  const parts = await getTextChangesetParts(ctx.env, record.id);
  const bytes = parts.step ? bytesOfBase64(parts.step) : null;
  const step = bytes ? UndoSteps.decode(bytes) : null;
  if (!step) return notFound();
  const threads = parts.threads ? (JSON.parse(parts.threads) as string[]) : [];
  const [state, author, adderKey]: [Uint8Array, Author, string] = await Promise.all([
    readLiveTabState(ctx.env, PDF_LIVE_TAB, record.tabId),
    authorOf(ctx, owner),
    adderKeyFor(document.id, owner),
  ]);
  const live = PdfLiveChanges.load([state]);
  const stored = PdfLiveChanges.stored(live);
  const update = revertPdfChangeset([state], step, threads, {
    key: adderKey,
    name: author.name,
    now: Date.now(),
    newId: () => crypto.randomUUID(),
  });
  if (!update) return nothing('no-change');
  const refused = await postPdfUpdate(ctx, where, update, {
    edits: true,
    adderKey,
    on: stored?.blob ?? null,
  });
  if (refused) return json(refused.body, { status: refused.status });
  const written = await recordPdfChangeset(
    ctx,
    {
      id: mintPdfChangesetId(),
      documentId: document.id,
      tabId: record.tabId,
      authorId: author.id,
      authorName: author.name,
      authorColor: author.color,
      tokenId: ctx.token?.id ?? null,
      summary: null,
      revertOf: record.id,
      createdAt: Date.now(),
      results: [`reverted ${record.id}`],
    },
    { ops: 'revert', step: UndoSteps.encode(UndoSteps.ofUpdate(update)), threads: [] },
  );
  console.info(
    `[pdf] changeset reverted id=${record.id} by=${written.id} document=${document.id} tab=${record.tabId}`,
  );
  if (ctx.token)
    ctx.waitUntil?.(afterChangeset.telemetry(ctx.env, 'Reverted', frontDoorOf(ctx.request)));
  const body: PdfRevertResponse = { changeset: written };
  return json(body);
}
