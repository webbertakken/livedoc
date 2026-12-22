'use client';

// Header and footer presets at the top of the set's dialog (docs/specs/035-pdf-documents/document-tools.md "Presets"):
// the Preset menu, "None" until one is chosen, whose choice puts its settings in the fields; Save as preset… asking a
// name in place, dimmed while every box is empty; Delete preset asking first. Each change is header-footer-presets.ts',
// LiveDoc's at once; one refused or failed is said under the menu, and what was done is said politely.
import { useState } from 'react';
import {
  HeaderFooterPresets,
  PDF_HEADER_PRESET_NAME_MAX_CHARS,
  type HeaderFooterPresetRecord,
} from '@livedoc/pdf-documents';
import { OfficeDialogSelect } from '@/components/office/OfficeDialogFields';
import {
  HEADER_PRESETS_COPY,
  deleteHeaderFooterPreset,
  loadHeaderFooterPresets,
  saveHeaderFooterPreset,
  useHeaderFooterPresets,
  type PresetChanged,
} from '@/lib/pdf-document/header-footer-presets';
import { PdfHeaderFooterForm } from '@/lib/pdf-document/pdf-header-footer';
import { track } from '@/lib/telemetry';
import { AskDelete, IN_PLACE_BUTTON, NameForm } from './PdfInPlaceForm';

/** "None": no preset chosen. */
const NONE = '';

/** The stamp a set read only for its settings takes; none of it is kept in a preset. */
const NO_STAMP = { date: '2000-01-01', name: '', title: '', added: 0 } as const;

export function PdfHeaderFooterPresets({
  ownerId,
  form,
  pages,
  font,
  onApply,
}: {
  ownerId: string;
  form: PdfHeaderFooterForm;
  // How many pages the document has: the fields' range is read against them.
  pages: number;
  // The person's Default font, for a preset's fields as for a new set's.
  font: string;
  onApply: (form: PdfHeaderFooterForm) => void;
}) {
  const { phase, presets } = useHeaderFooterPresets(ownerId, true);
  const [chosen, setChosen] = useState<string>(NONE);
  const [asking, setAsking] = useState<'name' | 'delete' | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [said, setSaid] = useState('');
  const preset = presets.find(({ id }) => id === chosen) ?? null;

  const choose = (id: string) => {
    setChosen(id);
    setProblem(null);
    const picked = presets.find((each) => each.id === id);
    if (!picked) return;
    onApply(PdfHeaderFooterForm.of(picked.settings, font));
    track('Pdf', 'Selected', 'HeaderFooter.Preset');
  };

  const settled = (changed: PresetChanged, done: () => void) => {
    if (!changed.ok) return setProblem(changed.problem);
    setProblem(null);
    setAsking(null);
    done();
  };

  const save = (typed: string) => {
    const read = PdfHeaderFooterForm.read(form, pages, NO_STAMP);
    if (!read.ok) return setProblem(read.problem);
    void saveHeaderFooterPreset(ownerId, typed, HeaderFooterPresets.of(read.set)).then((changed) =>
      settled(changed, () => {
        const name = HeaderFooterPresets.name(typed) ?? typed;
        track('Pdf', 'Changed', 'HeaderFooter.PresetSaved');
        setSaid(HEADER_PRESETS_COPY.saved(name));
      }),
    );
  };

  const remove = (gone: HeaderFooterPresetRecord) =>
    void deleteHeaderFooterPreset(ownerId, gone.id).then((changed) =>
      settled(changed, () => {
        setChosen(NONE);
        setSaid(HEADER_PRESETS_COPY.deleted(gone.name));
      }),
    );

  return (
    <section
      aria-label={HEADER_PRESETS_COPY.preset}
      className="flex flex-col gap-2"
      data-pdf-header-presets=""
    >
      <div className="flex flex-wrap items-center gap-2">
        {phase === 'failed' ? (
          <>
            <span className="text-body text-(--office-muted)">
              {HEADER_PRESETS_COPY.readFailed}
            </span>
            <button
              type="button"
              className={IN_PLACE_BUTTON}
              onClick={() => loadHeaderFooterPresets(ownerId)}
            >
              {HEADER_PRESETS_COPY.tryAgain}
            </button>
          </>
        ) : (
          <OfficeDialogSelect<string>
            label={HEADER_PRESETS_COPY.preset}
            value={phase === 'ready' ? chosen : NONE}
            disabled={phase !== 'ready'}
            options={[NONE, ...presets.map(({ id }) => id)]}
            labelOf={(id) =>
              id === NONE
                ? phase === 'ready'
                  ? HEADER_PRESETS_COPY.none
                  : HEADER_PRESETS_COPY.reading
                : (presets.find((each) => each.id === id)?.name ?? id)
            }
            onChange={choose}
          />
        )}
        <button
          type="button"
          className={IN_PLACE_BUTTON}
          disabled={phase !== 'ready' || !PdfHeaderFooterForm.hasWords(form)}
          onClick={() => {
            setProblem(null);
            setAsking('name');
          }}
        >
          {HEADER_PRESETS_COPY.saveAs}
        </button>
        {preset ? (
          <button
            type="button"
            className={IN_PLACE_BUTTON}
            onClick={() => {
              setProblem(null);
              setAsking('delete');
            }}
          >
            {HEADER_PRESETS_COPY.delete}
          </button>
        ) : null}
      </div>
      {asking === 'name' ? (
        <NameForm
          label={HEADER_PRESETS_COPY.saveAs}
          fieldLabel={HEADER_PRESETS_COPY.name}
          shown=""
          maxLength={PDF_HEADER_PRESET_NAME_MAX_CHARS}
          onSave={save}
          onCancel={() => setAsking(null)}
        />
      ) : asking === 'delete' && preset ? (
        <AskDelete
          body={HEADER_PRESETS_COPY.deleteAsk(preset.name)}
          onDelete={() => remove(preset)}
          onCancel={() => setAsking(null)}
        />
      ) : null}
      {problem ? (
        <p role="alert" className="text-body text-(--office-error)">
          {problem}
        </p>
      ) : null}
      <p aria-live="polite" aria-atomic="true" className="sr-only" data-pdf-header-presets-said="">
        {said}
      </p>
    </section>
  );
}
