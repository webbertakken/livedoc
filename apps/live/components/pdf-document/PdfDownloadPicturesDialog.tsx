'use client';

// File > Download > Pages as pictures… (docs/specs/035-pdf-documents/files-print-and-sync.md "Pages as pictures"):
// which pages, as Print asks; PNG or JPEG; and the resolution in dots an inch, PDF_PICTURE_DPI as it opens. A range or
// a resolution that is none says so under its field and downloads nothing.
import { useId, useState } from 'react';
import { PDF_PICTURE_DPI, PDF_PICTURE_MAX_DPI, PDF_PICTURE_MIN_DPI } from '@livedoc/pdf-documents';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import { OFFICE_PANEL_CONTROL } from '@/components/office/OfficePanel';
import { pictureDpiTaken, type PictureFormat } from '@/lib/pdf-document/pdf-page-pictures';
import type { PdfDownloads } from '@/lib/pdf-document/usePdfDownloads';
import { PAGES_OPTION, PAGES_RADIO, PdfPagesChoice, usePagesChoice } from './PdfPagesChoice';

export const DOWNLOAD_PICTURES_TITLE = 'Download pages as pictures';
export const PICTURE_DPI_PROBLEM = `From ${PDF_PICTURE_MIN_DPI} to ${PDF_PICTURE_MAX_DPI} dots an inch.`;

const FORMATS: readonly { readonly format: PictureFormat; readonly label: string }[] = [
  { format: 'png', label: 'PNG' },
  { format: 'jpeg', label: 'JPEG' },
];

type Props = PdfDownloads['pictures'] & {
  // The pages in the file, and the one in view, by its index.
  count: number;
  current: number;
  // Each page's label, null where it has none: Pages takes a label too.
  labels: readonly (string | null)[];
};

function Asked({ onClose, onDownload, count, current, labels }: Props) {
  const name = useId();
  const dpiField = useId();
  const problemId = useId();
  const choice = usePagesChoice(count, current, labels);
  const [format, setFormat] = useState<PictureFormat>('png');
  const [dpi, setDpi] = useState(String(PDF_PICTURE_DPI));
  const [wrongDpi, setWrongDpi] = useState(false);
  const download = () => {
    const resolution = Number(dpi);
    const taken = dpi.trim() !== '' && pictureDpiTaken(resolution);
    setWrongDpi(!taken);
    const chosen = choice.chosen();
    if (taken && chosen !== undefined) onDownload({ pages: chosen, format, dpi: resolution });
  };
  return (
    <OfficeDialog
      open
      onClose={onClose}
      title={DOWNLOAD_PICTURES_TITLE}
      primary={{ label: 'Download', onPress: download }}
    >
      <PdfPagesChoice choice={choice} rangeLabel="Pages to download" />
      <fieldset className="mt-4 grid gap-1">
        <legend className="mb-1 text-body">Format</legend>
        {FORMATS.map((option) => (
          <label key={option.format} className={PAGES_OPTION}>
            <input
              type="radio"
              name={`${name}-format`}
              className={PAGES_RADIO}
              checked={format === option.format}
              onChange={() => setFormat(option.format)}
            />
            {option.label}
          </label>
        ))}
      </fieldset>
      <div className="mt-4 grid gap-1">
        <div className="flex items-center gap-2">
          <label htmlFor={dpiField} className="text-body">
            Resolution
          </label>
          {/* No min or max: the browser's own check would stop the form before LiveDoc says why. */}
          <input
            id={dpiField}
            type="number"
            inputMode="numeric"
            value={dpi}
            aria-invalid={wrongDpi || undefined}
            aria-describedby={wrongDpi ? problemId : undefined}
            onChange={(event) => {
              setDpi(event.target.value);
              setWrongDpi(false);
            }}
            className={`${OFFICE_PANEL_CONTROL} w-20 tabular-nums`}
          />
          <span className="text-body">dpi</span>
        </div>
        {wrongDpi ? (
          <p id={problemId} role="alert" className="text-body text-(--office-error)">
            {PICTURE_DPI_PROBLEM}
          </p>
        ) : null}
      </div>
    </OfficeDialog>
  );
}

export function PdfDownloadPicturesDialog(props: Props) {
  // Each asking starts afresh: the dialog is drawn anew for it.
  return props.open ? <Asked {...props} /> : null;
}
