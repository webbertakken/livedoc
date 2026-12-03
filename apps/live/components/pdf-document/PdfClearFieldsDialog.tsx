'use client';

// Clear all fields, asked first (docs/specs/035-pdf-documents/fields.md "Filling", "Errors"): the shell's confirm
// dialog, saying what is emptied, for everyone.
import { ConfirmDialog } from '@/components/dialogs/ConfirmDialog';
import {
  CLEAR_FIELDS_CONFIRM,
  type PdfFieldClearing,
} from '@/lib/pdf-document/usePdfFieldClearing';

export function PdfClearFieldsDialog({ clearing }: { clearing: PdfFieldClearing }) {
  return (
    <ConfirmDialog
      open={clearing.asking !== null}
      title={clearing.asking?.title ?? ''}
      message={clearing.asking?.message ?? ''}
      confirmLabel={CLEAR_FIELDS_CONFIRM}
      onConfirm={clearing.confirm}
      onCancel={clearing.cancel}
    />
  );
}
