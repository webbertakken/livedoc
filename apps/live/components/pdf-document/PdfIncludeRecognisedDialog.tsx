'use client';

// Tools > Include recognised text's dialog (docs/specs/035-pdf-documents/scans.md "Writing it into the file"): what it
// does and that Undo can't take it back, with Include, saying "Including…" while it runs, and Cancel. On a signed
// file, Editing's question first (signing.md "Changes after a signature").
import { OfficeDialog } from '@/components/office/OfficeDialog';
import {
  INCLUDE_RECOGNISED_COPY,
  INCLUDE_RECOGNISED_TITLE,
  INCLUDING_COPY,
} from '@/lib/pdf-document/pdf-include-recognised';
import type { PdfIncludingRecognised } from '@/lib/pdf-document/usePdfIncludeRecognised';
import { PdfEditAnywayDialog } from './PdfEditAnywayDialog';

export function PdfIncludeRecognisedDialog({ including }: { including: PdfIncludingRecognised }) {
  if (including.invalidating)
    return (
      <PdfEditAnywayDialog
        sentence={including.invalidating}
        onEditAnyway={including.editAnyway}
        onCancel={including.keepSigned}
      />
    );
  if (!including.phase) return null;
  const busy = including.phase === 'including';
  return (
    <OfficeDialog
      open
      onClose={including.cancel}
      title={INCLUDE_RECOGNISED_TITLE}
      cancelFirst
      primary={{
        label: busy ? INCLUDING_COPY : 'Include',
        onPress: including.include,
        disabled: busy,
      }}
    >
      <p className="pt-1 text-body">{INCLUDE_RECOGNISED_COPY}</p>
    </OfficeDialog>
  );
}
