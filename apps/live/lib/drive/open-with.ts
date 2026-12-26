// Drive's "Open with" (docs/specs/022-drive-mirror/drive-mirror.md, "Open with"): the browser reads the file's
// appProperties and decides: open the document, offer **Import a copy** or, for a copy of a mirrored file, **Import as
// new document**, or say the file cannot be opened.

import { parseDocumentEnvelope } from '@livedoc/document';
import {
  DRIVE_FILE_EXTENSION,
  DRIVE_FILE_MIME,
  DRIVE_PROP_DOCUMENT_ID,
  DRIVE_PROP_ORIGIN,
} from '@livedoc/api-schema';
import { DriveApiError, type DriveClient } from './drive-client';
import type { LivedocPort } from './livedoc-port';
import { driveLog, driveWarn } from './log';
import { importAsNewDocument, type CopyPort } from './open-with-copy';
import type { OpenWithImportReason, OpenWithOutcome, OpenWithState } from './open-with-state';

export async function resolveOpenWith(
  deps: {
    drive: DriveClient;
    port: Pick<LivedocPort, 'canOpenDocument' | 'listItems'>;
    host: string;
  },
  state: OpenWithState,
): Promise<OpenWithOutcome> {
  let file;
  try {
    file = await deps.drive.getFile(state.fileId, state.resourceKey);
  } catch (err) {
    driveWarn('open-with-unreadable', { status: err instanceof DriveApiError ? err.status : null });
    if (err instanceof DriveApiError && (err.isRateLimit || err.isAuth)) throw err;
    return { kind: 'error', reason: 'unreadable' };
  }
  const documentId = file.appProperties[DRIVE_PROP_DOCUMENT_ID];
  const ours =
    file.mimeType === DRIVE_FILE_MIME ||
    file.name.toLowerCase().endsWith(DRIVE_FILE_EXTENSION) ||
    !!documentId;
  if (!ours) return { kind: 'error', reason: 'not-livedoc' };
  const name = file.name.replace(/\.livedoc$/i, '') || 'Document';
  if (!documentId) return { kind: 'import', reason: 'no-id', name };
  if (file.appProperties[DRIVE_PROP_ORIGIN] !== deps.host)
    return { kind: 'import', reason: 'foreign', name };
  // A copy of a mirrored file: it carries the document's id, but the mirror
  // records another file for it (docs/specs/022-drive-mirror/drive-mirror.md, "Copies made in Drive").
  const recorded = (await deps.port.listItems()).find(
    (i) => i.kind === 'document' && i.ldId === documentId,
  );
  if (recorded && recorded.driveFileId !== state.fileId) {
    driveLog('open-with', { outcome: 'copy' });
    return { kind: 'import', reason: 'copy', name };
  }
  if (await deps.port.canOpenDocument(documentId)) {
    driveLog('open-with', { outcome: 'open' });
    return { kind: 'open', documentId };
  }
  return { kind: 'import', reason: 'no-access', name };
}

export class OpenWithImportError extends Error {
  readonly failure: string;
  constructor(failure: string) {
    super(`open with import: ${failure}`);
    this.name = 'OpenWithImportError';
    this.failure = failure;
  }
}

// **Import a copy** (or, for a copy of a mirrored file, **Import as new
// document**): a new document in Documents from the file's contents.
export async function importOpenWithCopy(
  deps: { drive: DriveClient; port: CopyPort; host: string },
  state: OpenWithState,
  reason: OpenWithImportReason,
): Promise<string> {
  const text = await deps.drive.download(state.fileId, state.resourceKey);
  const parsed = parseDocumentEnvelope(text);
  if (!parsed.ok) throw new OpenWithImportError(parsed.failure);
  if (reason === 'copy') {
    const file = await deps.drive.getFile(state.fileId, state.resourceKey);
    return importAsNewDocument(deps, file, parsed.envelope);
  }
  const id = await deps.port.importDocumentCopy(parsed.envelope);
  driveLog('open-with-imported', { tabs: parsed.envelope.document.tabs.length });
  return id;
}
