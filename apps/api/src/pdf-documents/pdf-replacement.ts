// Replacing a PDF document's stored file (docs/specs/035-pdf-documents/live-editing-and-storage.md "Replacing the
// stored file"): what the PDF document declares to the room's shared replacement of a state with its row
// (docs/specs/006-document/kinds-outside-the-canvas.md "Live state"). A client that baked a new file asks; this
// judges the asking against the tab, the live changes and the sender's level, and says what the room writes and
// tells.
import {
  levelAtLeast,
  PDF_STORED_REASONS,
  type AccessLevel,
  type PdfReplacementRefusalName,
  type PdfStoredReason,
} from '@livedoc/api-schema';
import { FILE_TAB_MAX_BYTES, isBlobKey, pdfTabOf, type BlobKey } from '@livedoc/document';
import { PDF_MAX_PAGES, PdfLiveChanges, PdfStoredReplacement } from '@livedoc/pdf-documents';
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
};

const isCount = (value: unknown, most: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= most;

/** The asking an op holds, or null: every part is checked, since it arrives from a browser. */
export function parsePdfStored(op: unknown): PdfStoredAsked | null {
  if (typeof op !== 'object' || op === null) return null;
  const { kind, tabId, from, blob, size, pages, reason, at } = op as Record<string, unknown>;
  if (kind !== 'pdf-stored' || typeof tabId !== 'string') return null;
  if (!isBlobKey(from) || !isBlobKey(blob) || from === blob || !isBlobKey(at)) return null;
  if (!isCount(size, FILE_TAB_MAX_BYTES) || !isCount(pages, PDF_MAX_PAGES)) return null;
  const why = PDF_STORED_REASONS.find((known) => known === reason);
  return why ? { tabId, from, blob, size, pages, reason: why, at } : null;
}

const refused = (refusal: PdfReplacementRefusalName): LiveTabReplacement => ({ refusal });

async function judge(asking: LiveTabReplacementAsked): Promise<LiveTabReplacement> {
  const { env, documentId, tabId, tab, now } = asking;
  // `tabIdOf` has read the op already: it is one.
  const asked = parsePdfStored(asking.op)!;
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
      env: { ...env, FILES: files },
      documentId,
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
  // hidden information, leaves no earlier file behind.
  const earlier =
    reason === 'protected' || reason === 'hidden-removed' || reason === 'redacted'
      ? [...new Set([file.blob, ...(await previousStoredFiles(env, tabId)).map((p) => p.blob)])]
      : null;
  return {
    tab: { ...tab, blob, size },
    state: PdfLiveChanges.encode(state),
    statements: earlier
      ? [purgePreviousStatement(env, tabId)]
      : [previousStoredFileStatement(env, tabId, file, { at: now, reason })],
    told: [
      // Every editor's own copy of the tab's row follows, by the path a rename takes.
      { kind: 'tab-meta', tabId, patch: { blob, size } },
      { kind: 'pdf-stored', tabId, from, blob, size, pages, reason },
    ],
    log: `stored-file-replaced reason=${reason} from=${from.slice(0, 8)} to=${blob.slice(0, 8)}`,
    ...(earlier
      ? { after: () => purgeEarlierFiles(env, files, { documentId, tabId }, earlier, now) }
      : {}),
  };
}

export const PDF_REPLACEMENT: LiveTabReplace = {
  op: 'pdf-stored',
  tabIdOf: (op) => parsePdfStored(op)?.tabId ?? null,
  judge,
};
