'use client';

// Export field data's question (docs/specs/035-pdf-documents/fields.md "Exporting field data"): the shell's dialog
// asking the format, XFDF chosen first, and Export writing the file.
import { useId, useState } from 'react';
import type { FieldDataFormat } from '@livedoc/pdf-documents';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import { PDF_FIELD_DATA_COPY } from '@/lib/pdf-document/pdf-field-data';
import type { PdfFieldDataExporting } from '@/lib/pdf-document/usePdfFieldData';

const RADIO = 'size-icon-row shrink-0 accent-(--office-primary)';
const OPTION = 'flex min-h-row items-center gap-3 text-body pointer-coarse:min-h-11';
const FORMATS: readonly FieldDataFormat[] = ['xfdf', 'fdf'];

export function PdfFieldDataDialog({ exporting }: { exporting: PdfFieldDataExporting }) {
  const name = useId();
  const [format, setFormat] = useState<FieldDataFormat>('xfdf');
  return (
    <OfficeDialog
      open={exporting.asking}
      onClose={exporting.cancel}
      title={PDF_FIELD_DATA_COPY.title}
      primary={{ label: PDF_FIELD_DATA_COPY.export, onPress: () => exporting.exportAs(format) }}
    >
      <fieldset className="grid gap-1">
        <legend className="mb-1 text-body">{PDF_FIELD_DATA_COPY.format}</legend>
        {FORMATS.map((each) => (
          <label key={each} className={OPTION}>
            <input
              type="radio"
              name={`${name}-format`}
              className={RADIO}
              checked={format === each}
              onChange={() => setFormat(each)}
            />
            {PDF_FIELD_DATA_COPY[each]}
          </label>
        ))}
      </fieldset>
    </OfficeDialog>
  );
}
