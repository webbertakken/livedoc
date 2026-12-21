'use client';

// Editing's question before a rewrite of a signed file (docs/specs/035-pdf-documents/signing.md "Changes after a
// signature"): what the rewrite invalidates, Edit anyway and Cancel. One dialog for every operation that asks it.
import { OfficeDialog } from '@/components/office/OfficeDialog';
import { EDIT_ANYWAY_COPY } from '@/lib/pdf-document/pdf-edit-anyway';

export function PdfEditAnywayDialog({
  sentence,
  onEditAnyway,
  onCancel,
}: {
  /** What the question says; null while it is not asked. */
  sentence: string | null;
  onEditAnyway: () => void;
  onCancel: () => void;
}) {
  return (
    <OfficeDialog
      open={sentence !== null}
      onClose={onCancel}
      title={EDIT_ANYWAY_COPY.title}
      primary={{ label: EDIT_ANYWAY_COPY.action, onPress: onEditAnyway }}
    >
      <p className="text-body">{sentence}</p>
    </OfficeDialog>
  );
}
