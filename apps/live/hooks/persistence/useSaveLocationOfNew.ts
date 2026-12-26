import { useEffect, useSyncExternalStore } from 'react';
import { loadAuthConfig, subscribeAuthConfig } from '@/lib/auth-config';
import { saveLocationOfNew } from '@/lib/new-document/new-document-location';
import type { SaveLocationId } from '@/lib/save-locations';

const serverAnswer = (): SaveLocationId => 'browser';

/**
 * `saveLocationOfNew` as a dialog says it before anything is kept: read again once the host has answered whether it
 * offers sign-in, so what is said is where it goes.
 */
export function useSaveLocationOfNew(ownerId: string, here: boolean): SaveLocationId {
  useEffect(() => {
    void loadAuthConfig();
  }, []);
  return useSyncExternalStore(
    subscribeAuthConfig,
    () => saveLocationOfNew(ownerId, here),
    serverAnswer,
  );
}
