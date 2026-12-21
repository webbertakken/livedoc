'use client';

// Download PDF, asked where pages hold recognised words (docs/specs/035-pdf-documents/scans.md "Writing it into the
// file"): they are in LiveDoc only, and Include recognised text, unticked, writes them into that download alone.
import { useState } from 'react';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import type { PdfDownloadRecognised } from '@/lib/pdf-document/usePdfDownloadRecognised';

export const DOWNLOAD_RECOGNISED_TITLE = 'Download PDF';
export const RECOGNISED_IN_LIVEDOC_ONLY = "This PDF's recognised text is in LiveDoc only.";
export const INCLUDE_RECOGNISED_TEXT = 'Include recognised text';

function Asked({ asked }: { asked: PdfDownloadRecognised }) {
  const [include, setInclude] = useState(false);
  return (
    <OfficeDialog
      open
      onClose={asked.cancel}
      title={DOWNLOAD_RECOGNISED_TITLE}
      primary={{ label: 'Download', onPress: () => asked.answer(include) }}
    >
      <div className="flex flex-col gap-3 pt-1">
        <p className="text-body">{RECOGNISED_IN_LIVEDOC_ONLY}</p>
        <label className="flex items-center gap-2 text-body">
          <input
            type="checkbox"
            checked={include}
            onChange={(e) => setInclude(e.target.checked)}
            className="size-icon-row accent-(--office-primary)"
          />
          {INCLUDE_RECOGNISED_TEXT}
        </label>
      </div>
    </OfficeDialog>
  );
}

export function PdfDownloadRecognisedDialog({ asked }: { asked: PdfDownloadRecognised }) {
  // Each asking starts unticked: the dialog is drawn afresh for it.
  return asked.asking ? <Asked asked={asked} /> : null;
}
