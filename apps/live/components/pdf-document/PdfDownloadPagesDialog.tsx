'use client';

// File > Download > PDF, pages… (docs/specs/035-pdf-documents/files-print-and-sync.md "PDF, pages"): which pages, as
// Print asks, opening on a range; and, where pages hold recognised words, Include recognised text, unticked. A range
// that is none says so under its field and downloads nothing.
import { useState } from 'react';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import type { PdfDownloads } from '@/lib/pdf-document/usePdfDownloads';
import { INCLUDE_RECOGNISED_TEXT } from './PdfDownloadRecognisedDialog';
import { PAGES_OPTION, PAGES_RADIO, PdfPagesChoice, usePagesChoice } from './PdfPagesChoice';

export const DOWNLOAD_PAGES_TITLE = 'Download pages as PDF';

type Props = PdfDownloads['pages'] & {
  // The pages in the file, and the one in view, by its index.
  count: number;
  current: number;
  // Each page's label, null where it has none: Pages takes a label too.
  labels: readonly (string | null)[];
};

function Asked({ recognisedOffered, onClose, onDownload, count, current, labels }: Props) {
  const choice = usePagesChoice(count, current, labels, 'range');
  const [include, setInclude] = useState(false);
  const download = () => {
    const chosen = choice.chosen();
    if (chosen !== undefined) onDownload(chosen, recognisedOffered && include);
  };
  return (
    <OfficeDialog
      open
      onClose={onClose}
      title={DOWNLOAD_PAGES_TITLE}
      primary={{ label: 'Download', onPress: download }}
    >
      <PdfPagesChoice choice={choice} rangeLabel="Pages to download" />
      {recognisedOffered ? (
        <label className={`mt-4 ${PAGES_OPTION}`}>
          <input
            type="checkbox"
            className={PAGES_RADIO}
            checked={include}
            onChange={(event) => setInclude(event.target.checked)}
          />
          {INCLUDE_RECOGNISED_TEXT}
        </label>
      ) : null}
    </OfficeDialog>
  );
}

export function PdfDownloadPagesDialog(props: Props) {
  // Each asking starts afresh: the dialog is drawn anew for it.
  return props.open ? <Asked {...props} /> : null;
}
