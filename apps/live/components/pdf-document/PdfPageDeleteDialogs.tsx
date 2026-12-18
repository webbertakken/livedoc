'use client';

// Deleting pages' dialogs (docs/specs/035-pdf-documents/organising-pages.md "Deleting, extracting and replacing"): the
// question before a delete of many pages or of pages bookmarks and links lead to; on a signed file Editing's question
// first (signing.md "Changes after a signature"); and a polite status saying what was deleted.
import { OfficeDialog } from '@/components/office/OfficeDialog';
import { EDIT_ANYWAY_COPY } from '@/lib/pdf-document/pdf-edit-anyway';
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
      <OfficeDialog
        open={deletes.invalidating !== null}
        onClose={deletes.cancel}
        title={EDIT_ANYWAY_COPY.title}
        primary={{ label: EDIT_ANYWAY_COPY.action, onPress: deletes.editAnyway }}
      >
        <p className="text-body">{deletes.invalidating}</p>
      </OfficeDialog>
      <p aria-live="polite" aria-atomic="true" className="sr-only" data-pdf-pages-deleted-said="">
        {deletes.said}
      </p>
    </>
  );
}
