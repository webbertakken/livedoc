// A text document file changed here and in LiveDoc, merged by its text (docs/specs/027-repositories/native-files.md
// "A text document", both moved): `POST /api/documents/<id>/tabs/<tabId>/changesets` with `{ file, merge: true,
// base?, path, summary? }`. Both files are read as File › Open reads them; the file's new pictures go to the owner's
// gallery, the rest stored nowhere; the merge is
// one changeset, an Editor's, relayed and reverted as any text changeset is, into the tab as it stands. A base that
// does not read is no base: the merge is baseless, never refused, as the base is the command line's best find.
import type { TextChangesetWritten, TextFileMergeResponse } from '@livedoc/api-schema';
import { UndoSteps } from '@livedoc/live-updates';
import { mergeFileText, type TextDocumentFormat } from '@livedoc/text-documents';
import { adderKeyFor } from '../adder-key';
import { mintTextChangesetId } from '../changesets/changeset-id';
import { readLiveTabStateAt } from '../live-tabs/live-tab-store';
import { authorOf } from '../routes/changesets';
import type { DocumentRouteContext } from '../routes/context';
import { readTextFileOf } from '../text-documents/seed-text-documents';
import { TEXT_DOCUMENT_LIVE_TAB } from '../text-documents/text-document-live-tab';
import type { DocumentDTO } from '../types';
import type { FileChangesetBody } from './file-route';
import { newPicturesIntoGallery } from './merge-media';
import {
  postTextUpdate,
  recordTextChangeset,
  textChangesetLog,
  type TextChangesetResult,
} from './routes';

export type FileMergeTarget = {
  document: DocumentDTO;
  tabId: string;
  owner: string;
  format: TextDocumentFormat;
  started: number;
};

export async function submitFileMerge(
  ctx: DocumentRouteContext,
  target: FileMergeTarget,
  body: FileChangesetBody & { merge: NonNullable<FileChangesetBody['merge']> },
): Promise<TextChangesetResult> {
  const { document, tabId, owner, format, started } = target;
  const where = { documentId: document.id, tabId };
  const seed = { tabId, format };
  const file = await readTextFileOf(document.id, { ...seed, file: body.file });
  if (!file.ok) return { status: file.status, body: file.body };
  const base = body.merge.base
    ? await readTextFileOf(document.id, { ...seed, file: body.merge.base })
    : null;
  if (base && !base.ok) textChangesetLog('base-unread', { ...where, status: base.status });
  const [{ state }, author, adderKey] = await Promise.all([
    readLiveTabStateAt(ctx.env, TEXT_DOCUMENT_LIVE_TAB, tabId),
    authorOf(ctx, owner),
    adderKeyFor(document.id, owner),
  ]);
  // The file's new pictures go to the owner's gallery before the merge carries them in.
  const fileDocument = await newPicturesIntoGallery(
    ctx.env,
    owner,
    file.document,
    base?.ok ? base.document : null,
  );
  const merged = mergeFileText({
    state: [state],
    format,
    file: fileDocument,
    base: base?.ok ? base.document : null,
    path: body.merge.path,
    author: { key: adderKey, name: author.name, colour: author.color },
    now: started,
    newId: () => crypto.randomUUID(),
  });
  const baseless = !base?.ok;
  const answer = (changeset: TextChangesetWritten | null, dryRun = false): TextChangesetResult => {
    const answered: TextFileMergeResponse = {
      dryRun,
      changeset,
      results: [...merged.results],
      text: merged.results.join('\n'),
      merge: {
        conflicts: merged.conflicts.map((c) => ({ paragraph: c.paragraph, kind: c.kind })),
        unapplied: merged.unapplied.map((u) => ({ ...u })),
        baseless,
        threadsResolved: merged.threadsResolved,
        repliesRemoved: merged.repliesRemoved.map((r) => ({ ...r })),
      },
    };
    return { status: 200, body: answered };
  };
  const fields = {
    ...where,
    from: 'merge',
    type: file.fileType,
    bytes: body.file.byteLength,
    conflicts: merged.conflicts.length,
    formatting: merged.conflicts.filter((c) => c.kind === 'formatting').length,
    unapplied: merged.unapplied.length,
    threadsResolved: merged.threadsResolved,
    baseless,
  };
  if (ctx.url.searchParams.get('dryRun') === '1') {
    textChangesetLog('dry-run', { ...fields, ms: Date.now() - started });
    return answer(null, true);
  }
  if (!merged.update || UndoSteps.isEmpty(merged.step)) {
    textChangesetLog('nothing', fields);
    return answer(null);
  }
  const refused = await postTextUpdate(ctx, where, merged.update, { edits: true, adderKey });
  if (refused) return refused;
  const written = await recordTextChangeset(
    ctx,
    {
      id: mintTextChangesetId(),
      documentId: document.id,
      tabId,
      documentTab: merged.documentTab,
      authorId: author.id,
      authorName: author.name,
      authorColor: author.color,
      tokenId: ctx.token?.id ?? null,
      summary: body.summary,
      revertOf: null,
      createdAt: started,
      results: merged.results,
    },
    {
      ops: `merge ${file.fileType} ${body.file.byteLength} bytes${baseless ? ' baseless' : ''}`,
      step: UndoSteps.encode(merged.step),
      threads: merged.threads,
    },
  );
  textChangesetLog('merged', {
    ...fields,
    id: written.id,
    update: merged.update.byteLength,
    threads: merged.threads.length,
    ms: Date.now() - started,
  });
  return answer(written);
}
