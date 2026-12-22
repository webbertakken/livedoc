'use client';

// File > Replace file's own chrome (docs/specs/035-pdf-documents/files-print-and-sync.md "Replacing"): Editing's
// question on a signed file, and the notice bar while it runs and once it is done, with Previous versions and Dismiss.
import { PdfReplaceFileCopy } from '@/lib/pdf-document/pdf-replace-file';
import type { PdfFileReplacing } from '@/lib/pdf-document/usePdfReplaceFile';
import { PdfEditAnywayDialog } from './PdfEditAnywayDialog';
import { PdfNoticeBar } from './PdfNoticeBar';

export function PdfReplaceFile({
  replacing,
  onPreviousVersions,
}: {
  replacing: PdfFileReplacing;
  onPreviousVersions: () => void;
}) {
  const { phase } = replacing;
  return (
    <>
      {phase?.kind === 'replacing' ? (
        <PdfNoticeBar sentence={PdfReplaceFileCopy.replacing(phase.name)} />
      ) : null}
      {phase?.kind === 'replaced' ? (
        <PdfNoticeBar
          sentence={PdfReplaceFileCopy.replaced(phase.name)}
          action={PdfReplaceFileCopy.previousVersions}
          onAction={() => {
            replacing.dismiss();
            onPreviousVersions();
          }}
          onDismiss={replacing.dismiss}
        />
      ) : null}
      <PdfEditAnywayDialog
        sentence={replacing.invalidating}
        onEditAnyway={replacing.editAnyway}
        onCancel={replacing.keepSigned}
      />
    </>
  );
}
