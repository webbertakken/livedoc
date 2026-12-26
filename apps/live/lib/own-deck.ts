// The owner of a document edits it whatever link they came by (lib/document-session.ts), and a link below Editor
// carries the deck as its audience receives it (docs/specs/012-collaboration/presentation-mode.md "Who receives the
// notes"). Written back, that deck would take the notes with it, so such an open reads the owner's own deck first.

import type { SharedDocumentResolution } from '@/lib/api/core';
import { apiLoadDocument } from '@/lib/api-client';

/** The share resolution with the whole deck when the reader owns the document. Throws when that deck cannot be read:
 *  an owner never edits over a deck they were not given. */
export async function withOwnDeck(
  selfId: string,
  resolution: SharedDocumentResolution | null,
): Promise<SharedDocumentResolution | null> {
  if (!resolution || 'passwordRequired' in resolution) return resolution;
  const { document, role, tabId } = resolution;
  if (document.ownerId !== selfId || role === 'edit' || tabId !== null) return resolution;
  const own = await apiLoadDocument(selfId, document.id);
  if (!own) throw new Error(`[deck] the owner's own deck could not be read: ${document.id}`);
  return { ...resolution, document: { ...document, presentation: own.presentation } };
}
