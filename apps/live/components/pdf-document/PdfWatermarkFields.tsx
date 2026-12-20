'use client';

// The watermark dialog's fields (docs/specs/035-pdf-documents/document-tools.md "A watermark"): Source, where files
// are kept; Text with Font, Size and Colour, and Relative to the page with its Scale, or a picture's or a PDF page's
// file and scale (PdfWatermarkSourceFields);
// Rotation, Custom taking degrees; Opacity; Position's two offsets in millimetres from the page's middle;
// behind or in front; Show when printing and Show on screen, one kept ticked; and the pages (PdfArtifactPagesFields.tsx).
import { useId } from 'react';
import { PANEL_CHECK, PANEL_CHECK_ROW } from '@/components/text-document/TextDocumentPanelFields';
import { PDF_WATERMARK_MAX_CHARS } from '@livedoc/pdf-documents';
import { OfficeDialogSelect } from '@/components/office/OfficeDialogFields';
import { OfficeDialogColourField } from '@/components/office/OfficeDialogColourField';
import { PDF_DEFAULT_FONT_CHOICES } from '@/lib/pdf-document/pdf-default-font';
import {
  PDF_WATERMARK_SOURCES,
  PDF_WATERMARK_TURNS,
  PdfWatermarkCopy,
  type PdfWatermarkForm,
  type PdfWatermarkTurn,
} from '@/lib/pdf-document/pdf-watermark';
import type { PdfWatermarkSourcePicker } from '@/lib/pdf-document/usePdfWatermarkSource';
import { PdfArtifactPagesFields } from './PdfArtifactPagesFields';
import { PAGES_OPTION, PAGES_RADIO } from './PdfPagesChoice';
import { PdfWatermarkSourceFields } from './PdfWatermarkSourceFields';

const FIELD =
  'block h-field w-20 rounded-control border border-(--office-line) bg-transparent px-2 text-body text-(--office-ink) tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus) disabled:opacity-40 pointer-coarse:h-11 pointer-coarse:text-base';
const CONTROL =
  'h-field rounded-control border border-(--office-line) bg-transparent px-2 text-body outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus)';
const TEXT =
  'block min-h-16 w-full resize-y rounded-control border border-(--office-line) bg-transparent px-2 py-1 text-body text-(--office-ink) outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus) pointer-coarse:text-base';
const LEGEND = 'mb-2 text-body font-medium';
const LABEL = 'flex items-center gap-2 text-body text-(--office-muted)';

export function PdfWatermarkFields({
  form,
  picker,
  onChange,
}: {
  form: PdfWatermarkForm;
  // Choosing a picture or a PDF; null where only words are offered.
  picker: PdfWatermarkSourcePicker | null;
  onChange: (form: PdfWatermarkForm) => void;
}) {
  const id = useId();
  const set = (patch: Partial<PdfWatermarkForm>) => onChange({ ...form, ...patch });
  const words = form.source === 'text' || !picker;
  return (
    <div className="flex flex-col gap-4" data-pdf-watermark-fields="">
      {picker ? (
        <fieldset>
          <legend className={LEGEND}>{PdfWatermarkCopy.source}</legend>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {PDF_WATERMARK_SOURCES.map((source) => (
              <label key={source} className={PAGES_OPTION}>
                <input
                  type="radio"
                  name={`${id}-source`}
                  className={PAGES_RADIO}
                  checked={form.source === source}
                  onChange={() => set({ source })}
                />
                {PdfWatermarkCopy.sources[source]}
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}
      {picker && !words ? (
        <PdfWatermarkSourceFields form={form} picker={picker} onChange={set} />
      ) : null}
      {words ? (
        <>
          <label className="flex flex-col gap-1 text-body font-medium">
            {PdfWatermarkCopy.text}
            <textarea
              className={TEXT}
              value={form.text}
              maxLength={PDF_WATERMARK_MAX_CHARS}
              onChange={(event) => set({ text: event.target.value })}
            />
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <OfficeDialogSelect
              label={PdfWatermarkCopy.font}
              value={form.font}
              options={PDF_DEFAULT_FONT_CHOICES}
              onChange={(font) => set({ font })}
            />
            <label className={LABEL}>
              {PdfWatermarkCopy.size}
              <input
                className={FIELD}
                inputMode="decimal"
                value={form.size}
                disabled={form.textRelative}
                onChange={(event) => set({ size: event.target.value })}
              />
            </label>
            <span className={LABEL}>
              <span aria-hidden="true">{PdfWatermarkCopy.colour}</span>
              <OfficeDialogColourField
                label={PdfWatermarkCopy.colour}
                value={form.colour}
                className={CONTROL}
                onPick={(colour) => set({ colour: colour.toLowerCase() })}
              />
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className={PANEL_CHECK_ROW}>
              <input
                type="checkbox"
                className={PANEL_CHECK}
                checked={form.textRelative}
                onChange={(event) => set({ textRelative: event.target.checked })}
              />
              {PdfWatermarkCopy.relative}
            </label>
            <label className={LABEL}>
              {PdfWatermarkCopy.scale}
              <input
                className={FIELD}
                inputMode="numeric"
                value={form.textScale}
                disabled={!form.textRelative}
                onChange={(event) => set({ textScale: event.target.value })}
              />
              <span aria-hidden="true">%</span>
            </label>
          </div>
        </>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <OfficeDialogSelect<PdfWatermarkTurn>
          label={PdfWatermarkCopy.rotation}
          value={form.turn}
          options={PDF_WATERMARK_TURNS}
          labelOf={(turn) => PdfWatermarkCopy.turns[turn]}
          onChange={(turn) => set({ turn })}
        />
        {form.turn === 'custom' ? (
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
      <fieldset>
        <legend className={LEGEND}>{PdfWatermarkCopy.layer}</legend>
        <div className="flex flex-col gap-1">
          {([false, true] as const).map((behind) => (
            <label key={String(behind)} className={PAGES_OPTION}>
              <input
                type="radio"
                name={`${id}-layer`}
                className={PAGES_RADIO}
                checked={form.behind === behind}
                onChange={() => set({ behind })}
              />
              {behind ? PdfWatermarkCopy.behind : PdfWatermarkCopy.inFront}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className={LEGEND}>{PdfWatermarkCopy.shows}</legend>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {(['print', 'screen'] as const).map((where) => (
            <label key={where} className={PANEL_CHECK_ROW}>
              <input
                type="checkbox"
                className={PANEL_CHECK}
                checked={form[where]}
                // One stays ticked: a watermark shows somewhere.
                disabled={form[where] && !form[where === 'print' ? 'screen' : 'print']}
                onChange={(event) => set({ [where]: event.target.checked })}
              />
              {PdfWatermarkCopy[where]}
            </label>
          ))}
        </div>
      </fieldset>
      <PdfArtifactPagesFields form={form} onChange={set} />
    </div>
  );
}
