'use client';

// File > Open for an office kind (docs/specs/034-text-documents/files-and-print.md "Opening"): a kind that names the
// person's documents gets the Open a file dialog (OfficeOpenDialog, loaded on first use); any other, the computer's
// chooser at once. Binds the item `open`; a file taken, chosen or dropped, goes to the kind's `onFile`.
import { useMemo, useState, type ReactNode } from 'react';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { lazyPart } from '@/lib/lazy-part';
import { track } from '@/lib/telemetry';
import type { OfficeTelemetryKind } from './useOfficeContextMenu';

const OfficeOpenDialog = lazyPart('OfficeOpenDialog', () =>
  import('./OfficeOpenDialog').then((m) => m.OfficeOpenDialog),
);

export type OfficeFileOpening = {
  // The file picker's types, and what opening a picked file does.
  accept: string;
  onFile: (file: File) => void;
  // The Open a file dialog: whose documents it lists, this one left out, and the formats taken in words.
  dialog?: { ownerId: string; currentId: string; formats: string };
};

export function useOfficeOpening(
  opening: OfficeFileOpening | undefined,
  telemetryKind: OfficeTelemetryKind | undefined,
): { actions: OfficeActions; element: ReactNode } {
  const [picker, setPicker] = useState<HTMLInputElement | null>(null);
  const [showing, setShowing] = useState(false);
  const dialog = opening?.dialog ?? null;

  const actions = useMemo<OfficeActions>(() => {
    if (!opening) return {};
    if (!dialog) return { open: { run: () => picker?.click() } };
    return {
      open: {
        run: () => {
          if (telemetryKind) track('UI', 'Opened', `${telemetryKind}Open`);
          setShowing(true);
        },
      },
    };
  }, [opening, dialog, picker, telemetryKind]);

  if (!opening) return { actions, element: null };
  const element = dialog ? (
    showing ? (
      <OfficeOpenDialog
        ownerId={dialog.ownerId}
        currentId={dialog.currentId}
        accept={opening.accept}
        formats={dialog.formats}
        onFile={(file) => {
          if (telemetryKind) track('UI', 'Used', `${telemetryKind}OpenUpload`);
          setShowing(false);
          opening.onFile(file);
        }}
        onOpened={() => {
          if (telemetryKind) track('UI', 'Used', `${telemetryKind}OpenLiveDoc`);
        }}
        onClose={() => setShowing(false)}
      />
    ) : null
  ) : (
    <input
      ref={setPicker}
      type="file"
      accept={opening.accept}
      aria-label="Open a file"
      className="hidden"
      onChange={(e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (file) opening.onFile(file);
      }}
    />
  );
  return { actions, element };
}
