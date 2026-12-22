'use client';

// File > Share > Copy link (docs/specs/035-pdf-documents/reading-surface.md "File"): the document's own address on the
// clipboard, never the session's share code, for whoever may share it. Said either way, never silent.
import { useMemo } from 'react';
import { useToast } from '@/hooks/ui/useToast';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';

export const COPY_LINK = 'copy-link';
export const LINK_COPIED = 'Link copied';
export const LINK_NOT_COPIED = "The link couldn't be copied.";

/** The document's own address: this page's, without its query or its fragment. */
export const documentAddress = (location: Pick<Location, 'origin' | 'pathname'>): string =>
  `${location.origin}${location.pathname}`;

export function useOfficeCopyLink(mayShare: boolean): OfficeActions {
  const toast = useToast();
  return useMemo(
    (): OfficeActions =>
      mayShare
        ? {
            [COPY_LINK]: {
              run: () => {
                navigator.clipboard.writeText(documentAddress(window.location)).then(
                  () => {
                    track('UI', 'Copied', 'DocumentLink');
                    toast.success(LINK_COPIED);
                  },
                  (error: unknown) => {
                    console.warn('[office] link-copy-failed', String(error));
                    toast.error(LINK_NOT_COPIED);
                  },
                );
              },
            },
          }
        : {},
    [mayShare, toast],
  );
}
