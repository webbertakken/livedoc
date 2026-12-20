'use client';

// The background dialog's fields (docs/specs/035-pdf-documents/document-tools.md "A background"): Source, where files
// are kept; Colour from the one colour picker, or a picture's or a PDF page's file and scale
// (PdfWatermarkSourceFields); Rotation, Opacity and Position (PdfPlacingFields), Opacity alone for a colour; and the
// pages (PdfArtifactPagesFields).
import { useId } from 'react';
import { OfficeDialogColourField } from '@/components/office/OfficeDialogColourField';
import {
  PDF_BACKGROUND_SOURCES,
  PdfBackgroundCopy,
  type PdfBackgroundForm,
} from '@/lib/pdf-document/pdf-background';
import type { PdfWatermarkSourcePicker } from '@/lib/pdf-document/usePdfWatermarkSource';
import { PdfArtifactPagesFields } from './PdfArtifactPagesFields';
import { PAGES_OPTION, PAGES_RADIO } from './PdfPagesChoice';
import { PdfPlacingFields } from './PdfPlacingFields';
import { PdfWatermarkSourceFields } from './PdfWatermarkSourceFields';

const CONTROL =
  'h-field rounded-control border border-(--office-line) bg-transparent px-2 text-body outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus)';
const LEGEND = 'mb-2 text-body font-medium';
const LABEL = 'flex items-center gap-2 text-body text-(--office-muted)';

export function PdfBackgroundFields({
  form,
  picker,
  onChange,
}: {
  form: PdfBackgroundForm;
  // Choosing a picture or a PDF; null where only a colour is offered.
  picker: PdfWatermarkSourcePicker | null;
  onChange: (form: PdfBackgroundForm) => void;
}) {
  const id = useId();
  const set = (patch: Partial<PdfBackgroundForm>) => onChange({ ...form, ...patch });
  const colour = form.source === 'colour' || !picker;
  return (
    <div className="flex flex-col gap-4" data-pdf-background-fields="">
      {picker ? (
        <fieldset>
          <legend className={LEGEND}>{PdfBackgroundCopy.source}</legend>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {PDF_BACKGROUND_SOURCES.map((source) => (
              <label key={source} className={PAGES_OPTION}>
                <input
                  type="radio"
                  name={`${id}-source`}
                  className={PAGES_RADIO}
                  checked={form.source === source}
                  onChange={() => set({ source })}
                />
                {PdfBackgroundCopy.sources[source]}
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}
      {colour ? (
        <span className={LABEL}>
          <span aria-hidden="true">{PdfBackgroundCopy.colour}</span>
          <OfficeDialogColourField
            label={PdfBackgroundCopy.colour}
            value={form.colour}
            className={CONTROL}
            onPick={(picked) => set({ colour: picked.toLowerCase() })}
          />
        </span>
      ) : (
        <PdfWatermarkSourceFields form={form} picker={picker} onChange={set} />
      )}
      <PdfPlacingFields form={form} opacityOnly={colour} onChange={set} />
      <PdfArtifactPagesFields form={form} onChange={set} />
    </div>
  );
}
