import dynamic from 'next/dynamic';
import { useCallback, useState, type ReactNode } from 'react';
import type { ImportNotebooks } from './useRemarkableImport';

// Loaded on first open: the parser joins nothing on the host's first load.
const RemarkableImportDialog = dynamic(
  () => import('@/components/dialogs/RemarkableImportDialog').then((m) => m.RemarkableImportDialog),
  { ssr: false },
);

/**
 * The one entry any host offers for importing reMarkable notebooks as new documents
 * (docs/specs/020-import-export/remarkable-import.md "Where it lives"): call `openRemarkableImport` from the entry
 * point, render `dialog`.
 */
export function useRemarkableImportLauncher(importNotebooks: ImportNotebooks | undefined): {
  openRemarkableImport: (() => void) | undefined;
  dialog: ReactNode;
} {
  const [open, setOpen] = useState(false);
  const openRemarkableImport = useCallback(() => setOpen(true), []);
  return {
    openRemarkableImport: importNotebooks ? openRemarkableImport : undefined,
    dialog:
      open && importNotebooks ? (
        <RemarkableImportDialog importNotebooks={importNotebooks} onClose={() => setOpen(false)} />
      ) : null,
  };
}
