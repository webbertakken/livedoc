// The wizard's choices dimmed, each with its reason (docs/specs/007-editor/new-document-route.md "Choosing a mode";
// 013-workspace/new-document-menu.md, D852): PDF document where /new would keep it on LiveDoc on a host that stores
// no files. Where it would be kept follows useNewDocumentLocation's rule, answered only once each part is known.
import { useSyncExternalStore } from 'react';
import { useFilesEnabled } from '@/hooks/persistence/useFilesEnabled';
import { useSignInMode, type AuthConfig } from '@/lib/auth-config';
import { placementParamsFromSearch } from '@/lib/new-document-params';
import { pdfDocumentRefusal } from '@/lib/new-document/pdf-document-refusal';
import type { SaveLocationId } from '@/lib/save-locations';
import type { NewDocumentStepRefusals } from '@/components/palette/NewDocumentModeStep';

/** Where /new would keep a new document, or null while that is not known yet. */
export function expectedSaveLocation(who: {
  placed: boolean;
  signIn: AuthConfig['signIn'];
  /** Null until identity settles. */
  signedIn: boolean | null;
}): SaveLocationId | null {
  if (who.placed || who.signIn === 'off') return 'livedoc';
  if (who.signIn === 'unknown' || who.signedIn === null) return null;
  return who.signedIn ? 'livedoc' : 'browser';
}

const subscribeNever = () => () => {};
const readPlaced = () => {
  const { folderId, teamId } = placementParamsFromSearch(window.location.search);
  return !!(folderId || teamId);
};
const notPlaced = () => false;

export function useNewDocumentStepRefusals(identity: {
  authLoaded: boolean;
  accountId: string | null | undefined;
}): NewDocumentStepRefusals {
  const filesEnabled = useFilesEnabled();
  const signIn = useSignInMode();
  const placed = useSyncExternalStore(subscribeNever, readPlaced, notPlaced);
  const kept = expectedSaveLocation({
    placed,
    signIn,
    signedIn: identity.authLoaded ? !!identity.accountId : null,
  });
  const pdf = pdfDocumentRefusal(filesEnabled, kept);
  return pdf ? { 'pdf-document': pdf } : {};
}
