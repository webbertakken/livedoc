// A text document file sent back whole (docs/specs/027-repositories/native-files.md "A text document": only the file
// moved since its record): `POST /api/documents/<id>/tabs/<tabId>/changesets` with `{ file, baseRev?, summary? }`.
// The file is read as File › Open reads it; its whole model replaces the tab's state as one changeset, an Editor's,
// relayed and reverted as any text changeset is. A tab that moved past `baseRev` answers `412 stale_tab`.
import type { TextChangesetWritten, TextFileSendResponse } from '@livedoc/api-schema';
import { UndoSteps } from '@livedoc/live-updates';
import { applyFileChangeset, bytesOfBase64 } from '@livedoc/text-documents';
import { CHANGESET_SUMMARY_MAX, TEXT_FILE_PATH_MAX } from '@livedoc/api-schema';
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
import { submitFileMerge } from './merge-route';
import { readFileForTab } from '../text-documents/seed-text-documents';
import { TEXT_DOCUMENT_LIVE_TAB } from '../text-documents/text-document-live-tab';
import { storedTextDocumentTab } from '../text-documents/text-document-store';
import type { DocumentDTO } from '../types';
import {
  lockedTextTab,
  postTextUpdate,
  recordTextChangeset,
  textChangesetLog,
  type TextChangesetResult,
} from './routes';

export type FileChangesetBody = {
  file: Uint8Array;
  baseRev: number | null;
  summary: string | null;
  /** A merge of the file's text (both moved): the base file's bytes (null: none was found) and the file's path. */
  merge: { base: Uint8Array | null; path: string } | null;
  /** The file's path, as a sent file's replies name it; null: none given. */
  path: string | null;
  /** `--take file`: the file's threads replace the tab's (a whole file only). */
  take: boolean;
};

export const invalid = (message: string): TextChangesetResult => ({
  status: 400,
  body: { error: 'invalid_body', line: 0, operation: 0, message },
});

/** Whether a text changeset's body sends a file rather than operations. */
export const isFileBody = (raw: unknown): boolean =>
  typeof raw === 'object' && raw !== null && 'file' in raw;

const hasControl = (text: string) =>
  [...text].some((c) => c.charCodeAt(0) < 0x20 || c.charCodeAt(0) === 0x7f);

const badPath = (path: unknown): boolean =>
  typeof path !== 'string' || path === '' || path.length > TEXT_FILE_PATH_MAX || hasControl(path);

const PATH_WORDS = `"path" names the file in at most ${TEXT_FILE_PATH_MAX} characters, as its notes will`;

/** A merge's own fields, or none when the file is sent whole. */
function parseMerge(
  raw: Record<string, unknown>,
): { ok: true; value: FileChangesetBody['merge'] } | { ok: false; refused: TextChangesetResult } {
  const refused = (message: string) => ({ ok: false as const, refused: invalid(message) });
  if (raw.merge === undefined)
    return 'base' in raw ? refused('"base" comes with "merge": true') : { ok: true, value: null };
  if (raw.merge !== true) return refused('"merge" is true, or absent');
  if (raw.baseRev !== undefined)
    return refused('a merge takes no "baseRev": it merges into the tab as it stands');
  if (raw.take !== undefined) return refused('a merge takes no "take": a file is taken whole');
  const base =
    raw.base === undefined
      ? null
      : typeof raw.base === 'string'
        ? bytesOfBase64(raw.base)
        : undefined;
  if (base === undefined || base?.byteLength === 0)
    return refused('"base" is the base file’s bytes, base64, or absent');
  const { path } = raw;
  if (badPath(path)) return refused(PATH_WORDS);
  return { ok: true, value: { base, path: path as string } };
}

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
  const merge = parseMerge(raw);
  if (!merge.ok) return merge;
  if (raw.path !== undefined && badPath(raw.path))
    return { ok: false, refused: invalid(PATH_WORDS) };
  if (raw.take !== undefined && raw.take !== true)
    return { ok: false, refused: invalid('"take" is true, or absent') };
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
    value: {
      file,
      baseRev: (baseRev as number | undefined) ?? null,
      summary: summary.text,
      merge: merge.value,
      path: (raw.path as string | undefined) ?? null,
      take: raw.take === true,
    },
  };
}

/** Only an Editor sends a file: a Participant is refused, anyone less answered as the document answers them. */
export async function gateFile(
  ctx: DocumentRouteContext,
  document: DocumentDTO,
  tabId: string,
): Promise<TextChangesetResult | null> {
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
  return null;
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
  const denied = await gateFile(ctx, document, tabId);
  if (denied) return denied;
  const parsed = parseFileChangeset(raw);
  if (!parsed.ok) {
    textChangesetLog('refused', { ...where, from: 'file', error: 'invalid_body' });
    return parsed.refused;
  }
  const { file, baseRev, summary } = parsed.value;
  const stored = await storedTextDocumentTab(ctx.env, document.id, tabId);
  if (!stored) return { status: 404, body: { error: 'not_found' } };
  // Before the file's pictures reach the gallery.
  if (stored.locked) return lockedTextTab(where);
  if (parsed.value.merge)
    return submitFileMerge(
      ctx,
      { document, tabId, owner, format: stored.format, started },
      {
        ...parsed.value,
        merge: parsed.value.merge,
      },
    );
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
    take: parsed.value.take,
    resolver: {
      path: parsed.value.path ?? document.name,
      author: { key: adderKey, name: author.name, colour: author.color },
      now: started,
      newId: () => crypto.randomUUID(),
    },
  });
  const answer = (changeset: TextChangesetWritten | null, dryRun = false): TextChangesetResult => {
    const body: TextFileSendResponse = {
      dryRun,
      changeset,
      results: [...applied.results],
      text: applied.results.join('\n'),
      file: {
        threadsResolved: applied.threadsResolved,
        threadsRemoved: applied.threadsRemoved,
        repliesRemoved: applied.repliesRemoved.map((r) => ({ ...r })),
        conflicts: applied.conflicts.map((c) => ({ paragraph: c.paragraph, kind: c.kind })),
      },
    };
    return { status: 200, body };
  };
  const fields = {
    ...where,
    from: 'file',
    type: read.fileType,
    bytes: file.byteLength,
    take: parsed.value.take,
    threadsResolved: applied.threadsResolved,
    threadsRemoved: applied.threadsRemoved,
  };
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
