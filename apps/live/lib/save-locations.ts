// Where a new document is stored (docs/specs/006-document/save-locations.md): on the server or in this browser only.
// Nobody is asked: `defaultSaveLocationFor` decides, and `/new` branches its create on the id. A third store (GitHub,
// say) is one id in the union, a rule here for who gets it, and one create branch in /new.

export type SaveLocationId = 'livedoc' | 'browser';

// Where a new document goes when nobody picked (docs/specs/006-document/save-locations.md "The default
// depends on who is creating"): a guest starts This Browser, so a visitor trying things out never
// leaves an orphan on the server; a signed-in person, or anyone on a deployment without sign-in,
// starts on LiveDoc.
export function defaultSaveLocationFor(who: {
  signedIn: boolean;
  signInOffered: boolean;
}): SaveLocationId {
  return who.signInOffered && !who.signedIn ? 'browser' : 'livedoc';
}

// Whether an id resolves to the browser-only IndexedDB store (Offline Mode,
// docs/specs/006-document/offline-mode.md). Only the word `livedoc` sends a document to the server, so a location that
// went missing on the way keeps it here.
export function isOfflineLocation(id: SaveLocationId): boolean {
  return id !== 'livedoc';
}
