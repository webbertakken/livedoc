'use client';

// A PDF page's picture asked of the person (docs/specs/035-pdf-documents/objects.md "Pictures", "Errors"): its alt
// text, in the office's Alt text dialog, as soon as it is added and from Format > Alt text; and, for one too large to
// add as it is, whether to add it smaller.
import { ConfirmDialog } from '@/components/dialogs/ConfirmDialog';
import { OfficeAltTextDialog } from '@/components/office/OfficeAltTextDialog';
import { PAGE_PICTURE_LARGER } from '@/lib/pdf-document/pdf-page-picture';
import type { PdfPictures } from '@/lib/pdf-document/usePdfPictures';

export function PdfPictureDialogs({ pictures }: { pictures: PdfPictures }) {
  const { asking } = pictures;
  return (
    <>
      {asking ? (
        <OfficeAltTextDialog
          open
          alt={asking.alt}
          onApply={({ alt }) => asking.apply(alt)}
          onClose={pictures.closeAsking}
        />
      ) : null}
      <ConfirmDialog
        open={pictures.larger}
        title={PAGE_PICTURE_LARGER.title}
        message={PAGE_PICTURE_LARGER.message}
        confirmLabel={PAGE_PICTURE_LARGER.confirm}
        onConfirm={pictures.scaleDown}
        onCancel={pictures.cancelLarger}
      />
    </>
  );
}
