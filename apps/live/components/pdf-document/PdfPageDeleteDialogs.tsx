'use client';

// Deleting pages' dialogs (docs/specs/035-pdf-documents/organising-pages.md "Deleting, extracting and replacing"): the
// question before a delete of many pages or of pages bookmarks and links lead to; on a signed file Editing's question
// first (signing.md "Changes after a signature"); and a polite status saying what was deleted.
import { OfficeDialog } from '@/components/office/OfficeDialog';
import { PdfEditAnywayDialog } from './PdfEditAnywayDialog';
import { PdfPageDeletesCopy, type PdfPageDeletes } from '@/lib/pdf-document/usePdfPageDeletes';

export function PdfPageDeleteDialogs({ deletes }: { deletes: PdfPageDeletes }) {
  return (
    <>
      <OfficeDialog
        open={deletes.asking !== null}
        onClose={deletes.cancel}
        title={deletes.asking?.title ?? ''}
        primary={{ label: PdfPageDeletesCopy.action, onPress: deletes.confirm }}
      >
        <p className="text-body">{deletes.asking?.sentence}</p>
      </OfficeDialog>
      <PdfEditAnywayDialog
        sentence={deletes.invalidating}
        onEditAnyway={deletes.editAnyway}
        onCancel={deletes.cancel}
      />
      <p aria-live="polite" aria-atomic="true" className="sr-only" data-pdf-pages-deleted-said="">
        {deletes.said}
      </p>
    </>
  );
}
