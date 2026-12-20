'use client';

// Reduce file size's Advanced choices (docs/specs/035-pdf-documents/document-tools.md "Advanced"), shown under the
// preset once it is chosen: each kind of picture's resolution and quality, the fonts, and what to remove with what it
// loses, Tags' line a warning once ticked. A resolution out of bounds is said under its field.
import { useId } from 'react';
import {
  PDF_REDUCE_BALANCED_DPI,
  REDUCE_MONO_DPI,
  reduceDpiTaken,
  type ReducePictures,
  type ReduceQuality,
  type ReduceSettings,
} from '@livedoc/pdf-documents';
import { OFFICE_PANEL_CONTROL } from '@/components/office/OfficePanel';
import {
  REDUCE_ADVANCED_COPY as COPY,
  REDUCE_QUALITY_WORDS,
  REDUCE_REMOVALS,
} from '@/lib/pdf-document/pdf-reduce-advanced';
import { PAGES_OPTION, PAGES_RADIO } from './PdfPagesChoice';

const GROUP = 'grid gap-1';
const LEGEND = 'mb-1 text-body font-medium';
const DPI_FIELD = `${OFFICE_PANEL_CONTROL} w-20 tabular-nums`;

/** A tick and a resolution: the tick off leaves the pictures as they are. */
function Resolution({
  dpi,
  fallback,
  onChange,
}: {
  dpi: number | null;
  fallback: number;
  onChange: (dpi: number | null) => void;
}) {
  const tick = useId();
  const field = useId();
  const problem = useId();
  const wrong = dpi !== null && !reduceDpiTaken(dpi);
  return (
    <div className="grid gap-1">
      <div className="flex items-center gap-2">
        <label htmlFor={tick} className={PAGES_OPTION}>
          <input
            id={tick}
            type="checkbox"
            className={PAGES_RADIO}
            checked={dpi !== null}
            onChange={(event) => onChange(event.target.checked ? fallback : null)}
          />
          {COPY.downsample}
        </label>
        <input
          id={field}
          type="number"
          inputMode="numeric"
          aria-label={`${COPY.downsample} (${COPY.dpi})`}
          aria-invalid={wrong || undefined}
          aria-describedby={wrong ? problem : undefined}
          disabled={dpi === null}
          value={dpi ?? fallback}
          onChange={(event) => onChange(Number(event.target.value))}
          className={DPI_FIELD}
        />
        <span className="text-body">{COPY.dpi}</span>
      </div>
      {wrong ? (
        <p id={problem} className="text-supporting text-(--office-error)">
          {COPY.dpiRange}
        </p>
      ) : null}
    </div>
  );
}

function Pictures({
  legend,
  pictures,
  onChange,
}: {
  legend: string;
  pictures: ReducePictures;
  onChange: (pictures: ReducePictures) => void;
}) {
  const quality = useId();
  return (
    <fieldset className={GROUP}>
      <legend className={LEGEND}>{legend}</legend>
      <Resolution
        dpi={pictures.dpi}
        fallback={PDF_REDUCE_BALANCED_DPI}
        onChange={(dpi) => onChange({ ...pictures, dpi })}
      />
      <div className="flex items-center gap-2">
        <label htmlFor={quality} className="text-body">
          {COPY.quality}
        </label>
        <select
          id={quality}
          value={pictures.quality}
          disabled={pictures.dpi === null}
          onChange={(event) =>
            onChange({ ...pictures, quality: event.target.value as ReduceQuality })
          }
          className={OFFICE_PANEL_CONTROL}
        >
          {(Object.keys(REDUCE_QUALITY_WORDS) as ReduceQuality[]).map((each) => (
            <option key={each} value={each}>
              {REDUCE_QUALITY_WORDS[each]}
            </option>
          ))}
        </select>
      </div>
    </fieldset>
  );
}

export function PdfReduceAdvanced({
  settings,
  onChange,
}: {
  settings: ReduceSettings;
  onChange: (settings: ReduceSettings) => void;
}) {
  const ids = useId();
  const tick = (key: string) => `${ids}-${key}`;
  return (
    <div className="mt-3 grid max-h-[50dvh] gap-4 overflow-auto pl-6" data-pdf-reduce-advanced="">
      <Pictures
        legend={COPY.colour}
        pictures={settings.colour}
        onChange={(colour) => onChange({ ...settings, colour })}
      />
      <Pictures
        legend={COPY.grey}
        pictures={settings.grey}
        onChange={(grey) => onChange({ ...settings, grey })}
      />
      <fieldset className={GROUP}>
        <legend className={LEGEND}>{COPY.mono}</legend>
        <Resolution
          dpi={settings.mono}
          fallback={REDUCE_MONO_DPI}
          onChange={(mono) => onChange({ ...settings, mono })}
        />
      </fieldset>
      <fieldset className={GROUP}>
        <legend className={LEGEND}>{COPY.fonts}</legend>
        {(
          [
            ['subsetFonts', COPY.subset],
            ['unembedStandardFonts', COPY.unembed],
          ] as const
        ).map(([key, words]) => (
          <label key={key} htmlFor={tick(key)} className={PAGES_OPTION}>
            <input
              id={tick(key)}
              type="checkbox"
              className={PAGES_RADIO}
              checked={settings[key]}
              onChange={(event) => onChange({ ...settings, [key]: event.target.checked })}
            />
            {words}
          </label>
        ))}
      </fieldset>
      <fieldset className={GROUP}>
        <legend className={LEGEND}>{COPY.remove}</legend>
        {REDUCE_REMOVALS.map(({ key, name, loses, warns }) => {
          const on = settings.discard[key];
          return (
            <label key={key} htmlFor={tick(key)} className={`${PAGES_OPTION} items-start`}>
              <input
                id={tick(key)}
                type="checkbox"
                className={`${PAGES_RADIO} mt-1`}
                checked={on}
                onChange={(event) =>
                  onChange({
                    ...settings,
                    discard: { ...settings.discard, [key]: event.target.checked },
                  })
                }
              />
              <span className="grid">
                <span>{name}</span>
                <span
                  role={warns && on ? 'alert' : undefined}
                  className={`text-supporting ${warns && on ? 'text-(--office-error)' : 'text-(--office-muted)'}`}
                >
                  {loses}
                </span>
              </span>
            </label>
          );
        })}
      </fieldset>
    </div>
  );
}
