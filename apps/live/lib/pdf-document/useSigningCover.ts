'use client';

// What a certificate signature will cover (docs/specs/035-pdf-documents/signing.md "Certificate signatures": What it
// covers), kept current while the dialog's details step is open: read again on every change to the live changes,
// whoever made it. The snapshot is the cover as text, so a change that leaves it the same draws nothing new.
import { useCallback, useMemo, useSyncExternalStore } from 'react';
import type * as Y from 'yjs';
import { SigningCover } from '@livedoc/pdf-documents';

export function useSigningCover(
  doc: Y.Doc | null,
  pages: number,
  active: boolean,
): SigningCover | null {
  const watched = active ? doc : null;
  const subscribe = useCallback(
    (listener: () => void) => {
      if (!watched) return () => {};
      watched.on('update', listener);
      return () => watched.off('update', listener);
    },
    [watched],
  );
  const read = () => (watched ? JSON.stringify(SigningCover.read(watched, pages)) : null);
  const held = useSyncExternalStore(subscribe, read, () => null);
  return useMemo(() => (held === null ? null : (JSON.parse(held) as SigningCover)), [held]);
}
