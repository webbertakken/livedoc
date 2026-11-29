// A text document file sent back whole (docs/specs/027-repositories/native-files.md "A text document": only the file
// moved since its record): `POST /api/documents/<id>/tabs/<tabId>/changesets` with `{ file, baseRev?, summary? }`.
// The file is read as File › Open reads it; its whole model replaces the tab's state as one changeset, an Editor's,
// relayed and reverted as any text changeset is. A tab that moved past `baseRev` answers `412 stale_tab`.
import type { TextChangesetResponse, TextChangesetWritten } from '@livedoc/api-schema';
import { applyFileChangeset, bytesOfBase64, UndoSteps } from '@livedoc/text-documents';
import { CHANGESET_SUMMARY_MAX } from '@livedoc/api-schema';
import { adderKeyFor } from '../adder-key';
import { parseSummary } from '../changesets/request';
import { mintTextChangesetId } from '../changesets/changeset-id';
import { readLiveTabStateAt } from '../live-tabs/live-tab-store';
import { authorOf } from '../routes/changesets';
import {
  deniedParticipate,
  gateEdit,
  gateParticipate,
  type DocumentRouteContext,
} from '../routes/context';
import { readFileForTab } from '../text-documents/seed-text-documents';
import { TEXT_DOCUMENT_LIVE_TAB } from '../text-documents/text-document-live-tab';
import { storedTextDocumentTab } from '../text-documents/text-document-store';
import type { DocumentDTO } from '../types';
import {
  postTextUpdate,
  recordTextChangeset,
  textChangesetLog,
  type TextChangesetResult,
} from './routes';

export type FileChangesetBody = {
  file: Uint8Array;
  baseRev: number | null;
  summary: string | null;
};

const invalid = (message: string): TextChangesetResult => ({
  status: 400,
  body: { error: 'invalid_body', line: 0, operation: 0, message },
});

/** Whether a text changeset's body sends a file rather than operations. */
export const isFileBody = (raw: unknown): boolean =>
  typeof raw === 'object' && raw !== null && 'file' in raw;

export function parseFileChangeset(
  raw: Record<string, unknown>,
): { ok: true; value: FileChangesetBody } | { ok: false; refused: TextChangesetResult } {
  if ('ops' in raw) return { ok: false, refused: invalid('send "file" or "ops", not both') };
  const file = typeof raw.file === 'string' ? bytesOfBase64(raw.file) : null;
  if (!file || file.byteLength === 0)
    return { ok: false, refused: invalid('"file" is the file’s bytes, base64') };
  const { baseRev } = raw;
  if (baseRev !== undefined && !(Number.isSafeInteger(baseRev) && (baseRev as number) > 0))
    return { ok: false, refused: invalid('"baseRev" is the revision the file was written from') };
  const summary = parseSummary(raw.summary);
  if (!summary.ok)
    return {
      ok: false,
      refused:
        summary.refused === 'too_long'
          ? {
              status: 400,
              body: {
                error: 'invalid_value',
                message: `"summary" holds at most ${CHANGESET_SUMMARY_MAX} characters`,
              },
            }
          : invalid('"summary" must be a string'),
    };
  return {
    ok: true,
    value: { file, baseRev: (baseRev as number | undefined) ?? null, summary: summary.text },
  };
}

export async function submitFileChangeset(
  ctx: DocumentRouteContext,
  document: DocumentDTO,
  tabId: string,
  owner: string,
  raw: Record<string, unknown>,
): Promise<TextChangesetResult> {
  const started = Date.now();
  const where = { documentId: document.id, tabId };
  if (!(await gateEdit(ctx, document.id, document.ownerId, document.teamId, tabId))) {
    if (!(await gateParticipate(ctx, document.id, document.ownerId, document.teamId, tabId))) {
      const denied = await deniedParticipate(ctx, document, tabId);
      return { status: denied.status, body: await denied.json() };
    }
    textChangesetLog('refused', { ...where, error: 'forbidden_operation', from: 'file' });
    return {
      status: 403,
      body: {
        error: 'forbidden_operation',
        line: 0,
        operation: 0,
        message: 'sending a file needs an Editor',
      },
    };
  }
  const parsed = parseFileChangeset(raw);
  if (!parsed.ok) {
    textChangesetLog('refused', { ...where, from: 'file', error: 'invalid_body' });
    return parsed.refused;
  }
  const { file, baseRev, summary } = parsed.value;
  const stored = await storedTextDocumentTab(ctx.env, document.id, tabId);
  if (!stored) return { status: 404, body: { error: 'not_found' } };
  const read = await readFileForTab(ctx.env, document.id, owner, {
    tabId,
    format: stored.format,
    file,
  });
  if (!read.ok) return { status: read.status, body: read.body };
  const [{ state, rev }, author, adderKey] = await Promise.all([
    readLiveTabStateAt(ctx.env, TEXT_DOCUMENT_LIVE_TAB, tabId),
    authorOf(ctx, owner),
    adderKeyFor(document.id, owner),
  ]);
  if (baseRev !== null && baseRev !== rev) {
    textChangesetLog('refused', { ...where, from: 'file', error: 'stale_tab', baseRev, rev });
    return {
      status: 412,
      body: {
        error: 'stale_tab',
        line: 0,
        operation: 0,
        message: `the file was written from revision ${baseRev}; the tab is at ${rev}`,
      },
    };
  }
  const applied = applyFileChangeset({
    state: [state],
    document: read.document,
    imported: read.record,
    format: stored.format,
  });
  const answer = (changeset: TextChangesetWritten | null, dryRun = false): TextChangesetResult => {
    const body: TextChangesetResponse = {
      dryRun,
      changeset,
      results: [...applied.results],
      text: applied.results.join('\n'),
    };
    return { status: 200, body };
  };
  const fields = { ...where, from: 'file', type: read.fileType, bytes: file.byteLength };
  if (ctx.url.searchParams.get('dryRun') === '1') {
    textChangesetLog('dry-run', { ...fields, ms: Date.now() - started });
    return answer(null, true);
  }
  if (!applied.update || UndoSteps.isEmpty(applied.step)) {
    textChangesetLog('nothing', fields);
    return answer(null);
  }
  const refused = await postTextUpdate(ctx, where, applied.update, { edits: true, adderKey });
  if (refused) return refused;
  const written = await recordTextChangeset(
    ctx,
    {
      id: mintTextChangesetId(),
      documentId: document.id,
      tabId,
      documentTab: applied.documentTab,
      authorId: author.id,
      authorName: author.name,
      authorColor: author.color,
      tokenId: ctx.token?.id ?? null,
      summary,
      revertOf: null,
      createdAt: started,
      results: applied.results,
    },
    {
      ops: `file ${read.fileType} ${file.byteLength} bytes`,
      step: UndoSteps.encode(applied.step),
      threads: applied.threads,
    },
  );
  textChangesetLog('applied', {
    ...fields,
    id: written.id,
    update: applied.update.byteLength,
    ms: Date.now() - started,
  });
  return answer(written);
}
