// Replacing a PDF document's stored file (docs/specs/035-pdf-documents/live-editing-and-storage.md "Replacing the
// stored file"): what the PDF document declares to the room's shared replacement of a state with its row
// (docs/specs/006-document/kinds-outside-the-canvas.md "Live state"). A client that baked a new file asks; this
// judges the asking against the tab, the live changes and the sender's level, and says what the room writes and
// tells. Each replacement ends the term the live changes were in and begins the next, keeping the ended term's live
// changes; the room's own restore of a version of an earlier term is one too (version-history.md).
import {
  levelAtLeast,
  PDF_STORED_REASONS,
  type AccessLevel,
  type PdfReplacementRefusalName,
  type PdfStoredReason,
} from '@livedoc/api-schema';
import { FILE_TAB_MAX_BYTES, isBlobKey, pdfTabOf, type BlobKey } from '@livedoc/document';
import {
  PDF_MAX_PAGES,
  PdfLiveChanges,
  PdfStoredReplacement,
  PdfVersions,
} from '@livedoc/pdf-documents';
import { documentOwnerBlob } from '../db/blobs';
import { isAdditionTo } from './pdf-addition';
import type {
  LiveTabReplace,
  LiveTabReplacement,
  LiveTabReplacementAsked,
} from '../live-tabs/live-tab-kind';
import { previousStoredFiles, previousStoredFileStatement } from './pdf-previous';
import { purgeEarlierFiles, purgePreviousStatement } from './pdf-purge';
import { checkParticipantSignature } from './pdf-signature-check';
import {
  currentPdfTerm,
  keptPdfChanges,
  PDF_VERSION_TABLES,
  pdfHistoryCutStatements,
  pdfTermEndStatements,
} from './pdf-terms';
import { snapshotAt, versionRows } from '../live-versions/version-rows';

/** A replacement as a client asks it. */
export type PdfStoredAsked = {
  readonly tabId: string;
  readonly from: BlobKey;
  readonly blob: BlobKey;
  readonly size: number;
  readonly pages: number;
  readonly reason: PdfStoredReason;
  /** The fingerprint of the live changes the new file holds. */
  readonly at: string;
};

/** The least level each reason asks (live-editing-and-storage.md "Share roles"). */
const REASON_LEVEL: Record<PdfStoredReason, AccessLevel> = {
  budget: 'edit',
  flattened: 'edit',
  scaled: 'edit',
  reduced: 'edit',
  // redaction-and-protection.md "Share roles": setting, changing and removing protection are an Editor's.
  protected: 'edit',
  unprotected: 'edit',
  // redaction-and-protection.md "Share roles": removing hidden information is an Editor's.
  'hidden-removed': 'edit',
  // redaction-and-protection.md "Share roles": applying redactions is an Editor's.
  redacted: 'edit',
  // scans.md "Writing it into the file": including recognised text in the file is an Editor's.
  recognised: 'edit',
  // F7, ruled: a Participant signs with a certificate, by an addition (signing.md "Share roles").
  signed: 'participate',
  // A repository file folded back (files-print-and-sync.md "Repository sync"): an Editor's alone, judged here before
  // anything of the file, so it never reaches the checks a Participant's signed file passes.
  sync: 'edit',
  // File > Replace file (files-print-and-sync.md "Replacing"): another PDF taken as the stored file, an Editor's.
  replaced: 'edit',
};

const isCount = (value: unknown, most: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= most;

/** A version of an earlier term restored, as the room's own restore asks it (version-history.md "Restoring a version"). */
export type PdfRestoreAsked = {
  readonly tabId: string;
  readonly from: BlobKey;
  readonly version: string;
  readonly reason: 'restored';
  /** The fingerprint of the live changes the restore replaces. */
  readonly at: string;
};

/** The op the room's restore of a version of an earlier term asks its replacement with. */
export const pdfRestoreOp = (asked: Omit<PdfRestoreAsked, 'reason'>) => ({
  kind: 'pdf-stored',
  reason: 'restored',
  ...asked,
});

/** The restore an op holds, or null. */
function parsePdfRestore(op: Record<string, unknown>): PdfRestoreAsked | null {
  const { tabId, from, version, at } = op;
  if (typeof tabId !== 'string' || typeof version !== 'string' || version.length === 0) return null;
  if (!isBlobKey(from) || !isBlobKey(at)) return null;
  return { tabId, from, version, reason: 'restored', at };
}

/** The asking an op holds, or null: every part is checked, since it arrives from a browser. */
export function parsePdfStored(op: unknown): PdfStoredAsked | PdfRestoreAsked | null {
  if (typeof op !== 'object' || op === null) return null;
  const { kind, tabId, from, blob, size, pages, reason, at } = op as Record<string, unknown>;
  if (kind !== 'pdf-stored' || typeof tabId !== 'string') return null;
  if (reason === 'restored') return parsePdfRestore(op as Record<string, unknown>);
  if (!isBlobKey(from) || !isBlobKey(blob) || from === blob || !isBlobKey(at)) return null;
  if (!isCount(size, FILE_TAB_MAX_BYTES) || !isCount(pages, PDF_MAX_PAGES)) return null;
  const why = PDF_STORED_REASONS.find((known) => known === reason);
  return why ? { tabId, from, blob, size, pages, reason: why, at } : null;
}

const refused = (refusal: PdfReplacementRefusalName): LiveTabReplacement => ({ refusal });

async function judge(asking: LiveTabReplacementAsked): Promise<LiveTabReplacement> {
  // `tabIdOf` has read the op already: it is one.
  const asked = parsePdfStored(asking.op)!;
  return asked.reason === 'restored' ? judgeRestore(asking, asked) : judgeAsked(asking, asked);
}

/**
 * A version of an earlier term restored (version-history.md "Restoring a version"): an Editor's, its file the stored
 * file again while the owner holds its bytes, its live changes the version's with the threads of now.
 */
async function judgeRestore(
  asking: LiveTabReplacementAsked,
  asked: PdfRestoreAsked,
): Promise<LiveTabReplacement> {
  const { env, documentId, tabId, tab, now } = asking;
  if (!levelAtLeast(asking.level, 'edit')) return refused('level_too_low');
  const file = pdfTabOf(tab);
  if (!file || file.blob !== asked.from) return refused('stored_file_changed');
  const before = PdfLiveChanges.load(asking.stored);
  if ((await PdfLiveChanges.fingerprint(before)) !== asked.at) return refused('live_changes_moved');
  const term = await currentPdfTerm(env, tabId);
  const rows = await versionRows(env, PDF_VERSION_TABLES, tabId);
  const index = rows.findIndex((row) => row.id === asked.version);
  const version = rows[index];
  if (!version || version.term >= term || !isBlobKey(version.blob))
    return refused('version_not_found');
  const blob = version.blob;
  const kept = await keptPdfChanges(env, tabId, version.term);
  if (!kept) return refused('version_not_found');
  const held = await documentOwnerBlob(env, documentId, blob);
  if (!held) return refused('blob_missing');
  const read = PdfVersions.versionDocument([kept], snapshotAt(rows, index));
  const state = PdfStoredReplacement.restoredOn(before, read);
  // The room does not draw a file: the version's own record of its pages, where it holds one.
  const pages = PdfLiveChanges.stored(read)?.pages ?? 0;
  return {
    tab: { ...tab, blob, size: held.size },
    state: PdfLiveChanges.encode(state),
    statements: [
      previousStoredFileStatement(env, tabId, file, { at: now, reason: 'restored', term }),
      ...pdfTermEndStatements(env, tabId, { term, state: PdfLiveChanges.encode(before) }),
    ],
    told: [
      { kind: 'tab-meta', tabId, patch: { blob, size: held.size } },
      {
        kind: 'pdf-stored',
        tabId,
        from: file.blob,
        blob,
        size: held.size,
        pages,
        reason: 'restored',
      },
    ],
    log: `stored-file-replaced reason=restored from=${file.blob.slice(0, 8)} to=${blob.slice(0, 8)}`,
    opening: { reason: 'restored', restoredFrom: version.id },
  };
}

async function judgeAsked(
  asking: LiveTabReplacementAsked,
  asked: PdfStoredAsked,
): Promise<LiveTabReplacement> {
  const { env, documentId, tabId, tab, now } = asking;
  if (!levelAtLeast(asking.level, REASON_LEVEL[asked.reason])) return refused('level_too_low');
  const file = pdfTabOf(tab);
  if (!file || file.blob !== asked.from) return refused('stored_file_changed');
  // Nothing the room holds may be missing from the new file: a change stored since the bake is not in it.
  const before = PdfLiveChanges.load(asking.stored);
  if ((await PdfLiveChanges.fingerprint(before)) !== asked.at) return refused('live_changes_moved');
  const files = env.FILES;
  if (!files) return refused('files_unavailable');
  const held = await documentOwnerBlob(env, documentId, asked.blob);
  if (held?.size !== asked.size) return refused('blob_missing');
  // An Editor replaces by any trigger; anyone else's new file must be an addition to the stored file, where the live
  // changes rewrite nothing, and begin with the room's own bake of the live changes, a signature and nothing else
  // after it (signing.md "The signed file is checked by the room").
  if (!levelAtLeast(asking.level, 'edit')) {
    if (!PdfLiveChanges.rewrites(before) && !(await isAdditionTo(files, held, file)))
      return refused('not_an_addition');
    const checked = await checkParticipantSignature({
      env,
      documentId,
      asker: `person:${asking.adderKey ?? documentId}`,
      stored: file,
      signed: held,
      liveChanges: before,
    });
    if (!checked.ok) return refused(checked.refusal);
  }
  // The live changes stand on the new file from here, holding only the comment threads.
  const state = PdfStoredReplacement.stateOn(before, asked);
  const { blob, size, pages, reason, from } = asked;
  // redaction-and-protection.md "Writing it", "What applying removes": a protected file, a redacted one, or one rid of
  // hidden information, leaves no earlier file behind, and no history that held it (version-history.md).
  const earlier =
    reason === 'protected' || reason === 'hidden-removed' || reason === 'redacted'
      ? [...new Set([file.blob, ...(await previousStoredFiles(env, tabId)).map((p) => p.blob)])]
      : null;
  const term = await currentPdfTerm(env, tabId);
  return {
    tab: { ...tab, blob, size },
    state: PdfLiveChanges.encode(state),
    statements: earlier
      ? [
          purgePreviousStatement(env, tabId),
          ...pdfHistoryCutStatements(env, tabId),
          ...pdfTermEndStatements(env, tabId, { term, state: null }),
        ]
      : [
          previousStoredFileStatement(env, tabId, file, { at: now, reason, term }),
          ...pdfTermEndStatements(env, tabId, { term, state: PdfLiveChanges.encode(before) }),
        ],
    told: [
      // Every editor's own copy of the tab's row follows, by the path a rename takes.
      { kind: 'tab-meta', tabId, patch: { blob, size } },
      { kind: 'pdf-stored', tabId, from, blob, size, pages, reason },
    ],
    log: `stored-file-replaced reason=${reason} from=${from.slice(0, 8)} to=${blob.slice(0, 8)}`,
    // signing.md "Changes after a signature": the signed file is kept for good, named for its signer.
    opening: reason === 'signed' ? { reason, pinned: true } : { reason },
    ...(earlier
      ? {
          after: async () => {
            console.info(`[pdf] versions-cut reason=${reason} document=${documentId} tab=${tabId}`);
            await purgeEarlierFiles(env, files, { documentId, tabId }, earlier, now);
          },
        }
      : {}),
  };
}

export const PDF_REPLACEMENT: LiveTabReplace = {
  op: 'pdf-stored',
  tabIdOf: (op) => parsePdfStored(op)?.tabId ?? null,
  judge,
};
