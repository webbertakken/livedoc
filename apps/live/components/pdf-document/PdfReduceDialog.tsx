'use client';

// Tools > Reduce file size's dialog (docs/specs/035-pdf-documents/document-tools.md "Reducing's dialog"): what takes the bytes,
// as Properties > Size, and the presets, each saying what it does and what it costs; Reduce, saying "Reducing…" while
// the rewrite is made; then the result, "4.2 MB becomes 1.1 MB." with Keep and Cancel, or that it is no smaller, to
// close. On a signed file, Editing's question first (signing.md "Changes after a signature").
import { useId, useState } from 'react';
import {
  REDUCE_PRESET_SETTINGS,
  reduceSettingsChecked,
  type PdfSizeRead,
  type ReducePreset,
  type ReduceSettings,
} from '@livedoc/pdf-documents';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import {
  NOT_SMALLER,
  REDUCE_PRESETS,
  REDUCE_TITLE,
  reducedText,
  REDUCING_COPY,
} from '@/lib/pdf-document/pdf-reduce';
import type { PdfReducing } from '@/lib/pdf-document/usePdfReduce';
import { PdfEditAnywayDialog } from './PdfEditAnywayDialog';
import { PdfReduceAdvanced } from './PdfReduceAdvanced';
import { PAGES_OPTION, PAGES_RADIO } from './PdfPagesChoice';
import { PdfSizeTab } from './PdfPropertiesTabs';

export function PdfReduceDialog({
  reducing,
  readSize,
}: {
  reducing: PdfReducing;
  // The stored file's parts, as Properties > Size reads them.
  readSize: () => Promise<PdfSizeRead | null>;
}) {
  const name = useId();
  const [preset, setPreset] = useState<ReducePreset>(REDUCE_PRESETS[0]!.preset);
  const [advanced, setAdvanced] = useState<ReduceSettings>(REDUCE_PRESET_SETTINGS.advanced);
  // Advanced's own choices, the others' as they are; none where a resolution is out of bounds.
  const settings = reduceSettingsChecked(
    preset === 'advanced' ? advanced : REDUCE_PRESET_SETTINGS[preset],
  );
  const { phase, result } = reducing;
  if (reducing.invalidating)
    return (
      <PdfEditAnywayDialog
        sentence={reducing.invalidating}
        onEditAnyway={reducing.editAnyway}
        onCancel={reducing.keepSigned}
      />
    );
  if ((phase === 'smaller' || phase === 'keeping') && result)
    return (
      <OfficeDialog
        helpArticle="pdfTools"
        open
        onClose={reducing.cancel}
        title={REDUCE_TITLE}
        primary={{ label: 'Keep', onPress: reducing.keep, disabled: phase === 'keeping' }}
      >
        <p role="status" className="text-body" data-pdf-reduced="">
          {reducedText(result.before, result.after)}
        </p>
      </OfficeDialog>
    );
  if (phase === 'not-smaller')
    return (
      <OfficeDialog open onClose={reducing.cancel} title={REDUCE_TITLE}>
        <p role="status" className="text-body" data-pdf-reduced="">
          {NOT_SMALLER}
        </p>
      </OfficeDialog>
    );
  const busy = phase === 'reducing';
  return (
    <OfficeDialog
      open={phase !== null}
      onClose={reducing.cancel}
      title={REDUCE_TITLE}
      primary={{
        label: busy ? REDUCING_COPY : 'Reduce',
        onPress: () => {
          if (settings) reducing.reduce(settings);
        },
        disabled: busy || !settings,
      }}
    >
      {phase === null ? null : <PdfSizeTab read={readSize} />}
      <fieldset className="mt-4 grid gap-2" disabled={busy}>
        <legend className="mb-1 text-body">Preset</legend>
        {REDUCE_PRESETS.map((each) => (
          <label key={each.preset} className={`${PAGES_OPTION} items-start`}>
            <input
              type="radio"
              name={name}
              className={`${PAGES_RADIO} mt-1`}
              checked={preset === each.preset}
              onChange={() => setPreset(each.preset)}
            />
            <span className="grid">
              <span>{each.name}</span>
              <span className="text-supporting text-(--office-muted)">
                {each.does} {each.costs}
              </span>
            </span>
          </label>
        ))}
      </fieldset>
      {preset === 'advanced' ? (
        <PdfReduceAdvanced settings={advanced} onChange={setAdvanced} />
      ) : null}
    </OfficeDialog>
  );
}
