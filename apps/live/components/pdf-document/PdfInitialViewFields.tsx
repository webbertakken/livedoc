'use client';

// Properties' Initial view (docs/specs/035-pdf-documents/document-tools.md "Initial view"): the page, zoom and page
// display a reader opens the file with, and whether its bookmarks panel shows. An Editor in Editing changes them,
// applied with the rest of Description; everyone else reads them as text.
import { useId } from 'react';
import { INITIAL_DISPLAYS, type InitialDisplay, type InitialZoom } from '@livedoc/pdf-documents';
import { OfficeDialogSelect } from '@/components/office/OfficeDialogFields';
import {
  INITIAL_DISPLAY_WORDS,
  initialZoomChoices,
  initialZoomOf,
  initialZoomValue,
  PDF_INITIAL_VIEW_COPY as COPY,
} from '@/lib/pdf-document/pdf-initial-view';

/** The initial view as the dialog holds it: the page as a number from 1. */
export type PdfInitialViewFieldsValue = {
  readonly page: number;
  readonly zoom: InitialZoom;
  readonly display: InitialDisplay;
  readonly panel: boolean;
};

const NUMBER =
  'h-field w-20 rounded-control border border-(--office-line) bg-transparent px-2 text-body text-(--office-ink) tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus) pointer-coarse:h-11';

export function PdfInitialViewFields({
  value,
  held,
  pages,
  editable,
  onChange,
}: {
  value: PdfInitialViewFieldsValue;
  // The zoom as it opened: listed among the percentages where it is none of them.
  held: InitialZoom;
  pages: number;
  editable: boolean;
  onChange: (next: PdfInitialViewFieldsValue) => void;
}) {
  const id = useId();
  const zooms = initialZoomChoices(held);
  const zoomWords = new Map(zooms);
  return (
    <section
      aria-labelledby={`${id}-title`}
      className="mt-4 text-body"
      data-pdf-properties-initial-view=""
    >
      <h3 id={`${id}-title`} className="mb-1 font-medium">
        {COPY.title}
      </h3>
      {editable ? (
        <div className="grid gap-2">
          <div className="flex items-center gap-2 text-(--office-muted)">
            <label htmlFor={`${id}-page`}>{COPY.page}</label>
            <input
              id={`${id}-page`}
              type="number"
              inputMode="numeric"
              min={1}
              max={pages}
              step={1}
              value={value.page}
              onChange={(event) => {
                const typed = Math.round(Number(event.target.value));
                if (Number.isFinite(typed))
                  onChange({ ...value, page: Math.min(pages, Math.max(1, typed)) });
              }}
              className={NUMBER}
            />
            <span>{COPY.pageOf(pages)}</span>
          </div>
          <OfficeDialogSelect
            label={COPY.zoom}
            value={initialZoomValue(value.zoom)}
            options={zooms.map(([option]) => option)}
            labelOf={(option) => zoomWords.get(option) ?? option}
            onChange={(option) => onChange({ ...value, zoom: initialZoomOf(option) })}
          />
          <OfficeDialogSelect
            label={COPY.display}
            value={value.display}
            options={INITIAL_DISPLAYS}
            labelOf={(option) => INITIAL_DISPLAY_WORDS[option]}
            onChange={(display) => onChange({ ...value, display })}
          />
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={value.panel}
              onChange={(event) => onChange({ ...value, panel: event.target.checked })}
              className="size-icon-row accent-(--office-primary)"
            />
            {COPY.panel}
          </label>
        </div>
      ) : (
        <dl className="grid grid-cols-[7rem_1fr] gap-x-3 gap-y-1">
          {(
            [
              [COPY.page, `${value.page.toLocaleString('en-GB')} ${COPY.pageOf(pages)}`],
              [COPY.zoom, zoomWords.get(initialZoomValue(value.zoom)) ?? ''],
              [COPY.display, INITIAL_DISPLAY_WORDS[value.display]],
              [COPY.panel, value.panel ? 'Yes' : 'No'],
            ] as const
          ).map(([label, text]) => (
            <div key={label} className="contents">
              <dt className="text-(--office-muted)">{label}</dt>
              <dd>{text}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
