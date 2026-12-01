// The Copy document dialog's work (docs/specs/034-text-documents/files-and-print.md "Make a copy"): where a copy goes
// by default (`defaultCopyFolder` in `@livedoc/api-schema`), and making it, stored on LiveDoc by the api's copy route or in This Browser by the duplicate helper.
import type { CopiedReviewChoice } from '@livedoc/text-documents';
import { apiCopyDocument } from '@/lib/api-client';
import { ApiError } from '@/lib/api/core';

/** One of the person's own folders, as the dialog names it. */
export type CopyFolder = { id: string; name: string };

/** What the dialog asks for: the copy's name ('' for the default's), its folder and its review. */
export type CopyRequest = {
  ownerId: string;
  documentId: string;
  shareCode: string | null;
  // In This Browser: copied there, never filed in a folder.
  local: boolean;
  name: string;
  folderId: string | null;
  // Null where nothing is chosen (a Viewer's copy): the api's own rule decides.
  review: CopiedReviewChoice | null;
  // Share it with the same people: the owner's choice, false for anyone else and in This Browser.
  share: boolean;
};

export type CopyOutcome =
  // `shared`: null when no share was asked, false when the copy was made but left private.
  | { ok: true; id: string; shared: boolean | null }
  | { ok: false; reason: 'usage_exceeded' | 'failed' };

/** The copy made as asked, or why it was not. */
export async function copyOpenDocument(request: CopyRequest): Promise<CopyOutcome> {
  const { ownerId, documentId, shareCode, local, folderId, review, share } = request;
  const name = request.name.trim() || undefined;
  if (local) {
    // A This Browser copy's code (with the items it carries) loads only when one is made.
    const id = await import('@/lib/duplicate-document').then(
      ({ duplicateDocument }) =>
        duplicateDocument(ownerId, documentId, undefined, { name, review }),
      (error: unknown) => {
        console.error('[office-copy] copy code failed to load', error);
        return null;
      },
    );
    return id ? { ok: true, id, shared: null } : { ok: false, reason: 'failed' };
  }
  try {
    const copy = await apiCopyDocument(ownerId, documentId, {
      name,
      shareCode,
      folderId,
      ...(review ? { comments: review.comments, resolved: review.resolved } : {}),
      ...(share ? { share } : {}),
    });
    return { ok: true, id: copy.document.id, shared: copy.shared };
  } catch (error) {
    const usage = error instanceof ApiError && error.code === 'usage_exceeded';
    return { ok: false, reason: usage ? 'usage_exceeded' : 'failed' };
  }
}
