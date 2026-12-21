'use client';

// A watermark's or a background's place (docs/specs/035-pdf-documents/document-tools.md "A watermark", "A
// background"): Rotation, Custom taking degrees; Opacity; and Position's two offsets in millimetres from the page's
// middle. A colour background asks Opacity alone.
import { useId } from 'react';
import { OfficeDialogSelect } from '@/components/office/OfficeDialogFields';
import {
  PDF_WATERMARK_TURNS,
  PdfWatermarkCopy,
  type PdfPlacingForm,
  type PdfWatermarkTurn,
} from '@/lib/pdf-document/pdf-watermark';

const FIELD =
  'block h-field w-20 rounded-control border border-(--office-line) bg-transparent px-2 text-body text-(--office-ink) tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus) disabled:opacity-40 pointer-coarse:h-11 pointer-coarse:text-base';
const LEGEND = 'mb-2 text-body font-medium';
const LABEL = 'flex items-center gap-2 text-body text-(--office-muted)';

export function PdfPlacingFields({
  form,
  opacityOnly = false,
  onChange,
}: {
  form: PdfPlacingForm;
  // A colour background fills the page: no turn or place is asked of it.
  opacityOnly?: boolean;
  onChange: (patch: Partial<PdfPlacingForm>) => void;
}) {
  const id = useId();
  const set = onChange;
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        {opacityOnly ? null : (
          <OfficeDialogSelect<PdfWatermarkTurn>
            label={PdfWatermarkCopy.rotation}
            value={form.turn}
            options={PDF_WATERMARK_TURNS}
            labelOf={(turn) => PdfWatermarkCopy.turns[turn]}
            onChange={(turn) => set({ turn })}
          />
        )}
        {!opacityOnly && form.turn === 'custom' ? (
          <label className={LABEL}>
            {PdfWatermarkCopy.degrees}
            <input
              className={FIELD}
              inputMode="numeric"
              value={form.degrees}
              onChange={(event) => set({ degrees: event.target.value })}
            />
          </label>
        ) : null}
        <label className={LABEL}>
          {PdfWatermarkCopy.opacity}
          <input
            className={FIELD}
            inputMode="numeric"
            value={form.opacity}
            onChange={(event) => set({ opacity: event.target.value })}
          />
          <span aria-hidden="true">%</span>
        </label>
      </div>
      {opacityOnly ? null : (
        <fieldset aria-describedby={`${id}-hint`}>
          <legend className={LEGEND}>{PdfWatermarkCopy.position}</legend>
          <p id={`${id}-hint`} className="mb-2 text-supporting text-(--office-muted)">
            {PdfWatermarkCopy.positionHint}
          </p>
          <div className="flex flex-wrap gap-3">
            {(['right', 'up'] as const).map((side) => (
              <label key={side} className={LABEL}>
                {PdfWatermarkCopy[side]}
                <input
                  className={FIELD}
                  inputMode="decimal"
                  value={form[side]}
                  aria-describedby={`${id}-hint`}
                  onChange={(event) => set({ [side]: event.target.value })}
                />
                <span aria-hidden="true">mm</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
    </>
  );
}
