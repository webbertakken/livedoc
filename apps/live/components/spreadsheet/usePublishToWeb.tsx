'use client';

// File › Share › Publish to Web (docs/specs/029-sheets/files-and-print.md "Copies, sharing and publishing", D704):
// bound only for whoever may share, its dialog published from the editor's own share links, never a state of its own.
import { useState, type ReactNode } from 'react';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { debugLog } from '@/lib/debug-log';
import { publishedLinks, type SpreadsheetPublishSource } from '@/lib/spreadsheet/publish-to-web';
import { track } from '@/lib/telemetry';
import { PublishToWebDialog } from './PublishToWebDialog';

export const PUBLISH_TO_WEB_ITEM = 'publish-to-web';
export const PUBLISH_FAILED = 'Publishing didn’t work. Try again.';

export function usePublishToWeb(
  source: SpreadsheetPublishSource | null,
  sheets: readonly { id: string; name: string }[],
): { actions: OfficeActions; dialog: ReactNode } {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  // When the dialog opened: an expiring link counts as published until then.
  const [openedAt, setOpenedAt] = useState(0);
  if (!source) return { actions: {}, dialog: null };
  const published = publishedLinks(source.links, openedAt);

  const publish = async () => {
    setBusy(true);
    setFailure(null);
    const link = await source.create();
    setBusy(false);
    if (!link) {
      console.warn('[spreadsheet] publish failed');
      setFailure(PUBLISH_FAILED);
      return;
    }
    debugLog('[spreadsheet] published');
    track('Document', 'Shared', 'Publish');
  };
  const stop = async () => {
    setBusy(true);
    setFailure(null);
    for (const link of published) await source.revoke(link.code);
    setBusy(false);
    debugLog('[spreadsheet] unpublished', { links: published.length });
    track('Document', 'Removed', 'Publish');
  };

  return {
    actions: {
      [PUBLISH_TO_WEB_ITEM]: {
        run: () => {
          setFailure(null);
          setOpenedAt(Date.now());
          setOpen(true);
        },
      },
    },
    dialog: open ? (
      <PublishToWebDialog
        origin={window.location.origin}
        sheets={sheets}
        code={published[0]?.code ?? null}
        passwordSet={source.passwordSet}
        busy={busy}
        failure={failure}
        onPublish={() => void publish()}
        onStop={() => void stop()}
        onClose={() => setOpen(false)}
      />
    ) : null,
  };
}
