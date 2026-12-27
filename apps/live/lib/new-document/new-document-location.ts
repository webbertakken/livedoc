// Where a document made on the Explorer is stored (docs/specs/006-document/save-locations.md "The default depends on
// who is creating"): LiveDoc when it is placed in a folder or a team's library, which are places on the server, else
// the default for who is creating. One answer for a new document and for a file that arrives as one; and where what is
// made while a document is open is stored (docs/specs/006-document/offline-mode.md "What is made from a document").
import { isAccountIdShape } from '@livedoc/api-schema';
import { loadAuthConfig, signInOfferedHere } from '@/lib/auth-config';
import { isOfflineId } from '@/lib/offline/offline-ids';
import { defaultSaveLocationFor, type SaveLocationId } from '@/lib/save-locations';
import type { NewDocumentCreator } from './new-document-creator';

export function newDocumentLocationFor(
  place: { folderId?: string | null; teamId?: string | null },
  creator: Pick<NewDocumentCreator, 'signedIn'>,
): SaveLocationId {
  if (place.folderId || place.teamId) return 'livedoc';
  return defaultSaveLocationFor({
    signedIn: creator.signedIn,
    signInOffered: signInOfferedHere() === true,
  });
}

/**
 * Where something new `ownerId` brings while a document is open is stored: a file opened from the computer, a signature
 * kept. In This Browser where the open document is (`here`), whoever they are: they keep it off the servers on purpose.
 * Else where a new document of theirs starts, so a guest's stays in this browser too, and so while the host has not said
 * whether it offers sign-in: a guest is never sent to a server on a guess.
 */
export function saveLocationOfNew(ownerId: string, here: boolean): SaveLocationId {
  if (here) return 'browser';
  return defaultSaveLocationFor({
    signedIn: isAccountIdShape(ownerId),
    signInOffered: signInOfferedHere() !== false,
  });
}

/** `saveLocationOfNew` for the open document's id. */
export const saveLocationOfNewFrom = async (
  ownerId: string,
  documentId: string,
): Promise<SaveLocationId> => {
  if (await isOfflineId(documentId)) return 'browser';
  if (signInOfferedHere() === null) await loadAuthConfig();
  return saveLocationOfNew(ownerId, false);
};

/** Where what is made of a document's own content is stored: with it. */
export const saveLocationBeside = async (documentId: string): Promise<SaveLocationId> =>
  (await isOfflineId(documentId)) ? 'browser' : 'livedoc';
