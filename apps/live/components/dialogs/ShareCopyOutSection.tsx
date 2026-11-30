'use client';

// Copy out (docs/specs/013-workspace/copy-out.md "The Share dialog"): one switch, on by default, that lets the
// document's Viewers and Participants download, print, make a copy and copy, or not. It reads the setting with the
// share list (already asked for the dialog, so deduped) and saves as it is flipped; a failed save puts the switch back
// and says so. Telemetry fires before the write, as every settings flip does.

import { useEffect, useState } from 'react';
import { SettingsRow } from '@/components/dialogs/settings/SettingsRow';
import { apiListShareLinks, apiSetViewersCopyOut } from '@/lib/api-client';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { useToast } from '@/hooks/ui/useToast';

export const COPY_OUT_COPY = {
  label: 'Viewers and Participants Can Download, Print and Copy',
  description:
    'Turn off to hide download, print, make a copy and copy from them. What they can see, they can still read.',
  failed: 'Could not change the setting. Try again.',
} as const;

export function ShareCopyOutSection({
  ownerId,
  documentId,
  busy,
}: {
  ownerId: string;
  documentId: string;
  busy: boolean;
}) {
  const toast = useToast();
  // Null until read: the switch waits rather than show a guess.
  const [open, setOpen] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let live = true;
    apiListShareLinks(ownerId, documentId)
      .then((read) => {
        if (live) setOpen(read.viewersCopyOut);
      })
      .catch((err: unknown) => {
        debugLog('[copy-out] read-failed', err);
        // The default: what every document allows until its sharing turns it off.
        if (live) setOpen(true);
      });
    return () => {
      live = false;
    };
  }, [ownerId, documentId]);

  const change = async (next: boolean) => {
    track('Document', 'Shared', next ? 'CopyOutOn' : 'CopyOutOff');
    const before = open;
    setOpen(next);
    setSaving(true);
    try {
      setOpen(await apiSetViewersCopyOut(ownerId, documentId, next));
    } catch (err) {
      debugLog('[copy-out] save-failed', err);
      setOpen(before);
      toast.error(COPY_OUT_COPY.failed);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      data-tour-id="share-copy-out"
      className="flex flex-col gap-2 border-t border-slate-100 pt-4 dark:border-slate-800"
    >
      <SettingsRow
        row={{
          key: 'share-copy-out',
          label: COPY_OUT_COPY.label,
          description: COPY_OUT_COPY.description,
        }}
        checked={open ?? true}
        onChange={(next) => void change(next)}
        disabled={busy || saving || open === null}
      />
    </div>
  );
}
