'use client';

// Cropping pages' dialogs (docs/specs/035-pdf-documents/organising-pages.md "Rotating, cropping and resizing",
// "Errors"): Crop pages, its margins in millimetres from each edge of the sheet as shown, Remove white margins, which
// pages it applies to, the words that what is cropped off is hidden, Advanced's box, and Crop, Cancel and Reset; on a
// signed file Editing's question first (signing.md "Changes after a signature"); and a polite status saying what was
// cropped.
import { useId, useState } from 'react';
import { PAGE_BOX_KINDS, type PageBoxKind, type PageMargins } from '@livedoc/pdf-documents';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import { OfficeDialogSelect } from '@/components/office/OfficeDialogFields';
import type { PdfCropScope } from '@/lib/pdf-document/pdf-page-crop';
import {
  PdfPageCropsCopy,
  type PdfCropAsking,
  type PdfPageCrops,
} from '@/lib/pdf-document/usePdfPageCrops';
import { PdfEditAnywayDialog } from './PdfEditAnywayDialog';
import { PAGES_OPTION, PAGES_RADIO } from './PdfPagesChoice';

const SIDES = ['top', 'bottom', 'left', 'right'] as const;

const FIELD =
  'block h-field w-20 rounded-control border border-(--office-line) bg-transparent px-2 text-body text-(--office-ink) tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus) disabled:opacity-40 pointer-coarse:h-11 pointer-coarse:text-base';

/** A margin typed: a number of millimetres from 0, else null. */
const marginOf = (typed: string): number | null => {
  const value = Number(typed.trim().replace(',', '.'));
  return typed.trim() !== '' && Number.isFinite(value) && value >= 0 ? value : null;
};

const shown = (margins: PageMargins): Record<keyof PageMargins, string> => ({
  top: String(margins.top),
  bottom: String(margins.bottom),
  left: String(margins.left),
  right: String(margins.right),
});

export function PdfPageCropDialogs({ crops }: { crops: PdfPageCrops }) {
  return (
    <>
      {crops.asking ? <CropPagesDialog crops={crops} asking={crops.asking} /> : null}
      <PdfEditAnywayDialog
        sentence={crops.invalidating}
        onEditAnyway={crops.editAnyway}
        onCancel={crops.cancel}
      />
      <p aria-live="polite" aria-atomic="true" className="sr-only" data-pdf-pages-cropped-said="">
        {crops.said}
      </p>
      <p aria-live="polite" aria-atomic="true" className="sr-only" data-pdf-crop-tool-said="">
        {crops.toolSaid}
      </p>
    </>
  );
}

function CropPagesDialog({ crops, asking }: { crops: PdfPageCrops; asking: PdfCropAsking }) {
  const scopeName = useId();
  const problemId = useId();
  const fieldId = useId();
  const unitId = useId();
  const scopes: readonly PdfCropScope[] = [
    asking.chosen.length > 0 ? 'selected' : 'page',
    'all',
    'odd',
    'even',
  ];
  const [scope, setScope] = useState<PdfCropScope>(scopes[0]!);
  const [kind, setKind] = useState<PageBoxKind>('crop');
  const [typed, setTyped] = useState(() => shown(asking.fills.crop));
  const [white, setWhite] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const chooseKind = (next: PageBoxKind) => {
    setKind(next);
    setTyped(shown(asking.fills[next]));
    setRefused(null);
  };

  const submit = async () => {
    const read = SIDES.map((side) => marginOf(typed[side]));
    if (!white && read.some((value) => value === null)) {
      setRefused(PdfPageCropsCopy.notANumber);
      return;
    }
    const [top, bottom, left, right] = read.map((value) => value ?? 0) as [
      number,
      number,
      number,
      number,
    ];
    setBusy(true);
    const answer = await crops.crop({
      margins: { top, bottom, left, right },
      white,
      kind: white ? 'crop' : kind,
      scope,
    });
    setBusy(false);
    setRefused(answer);
  };

  return (
    <OfficeDialog
      open
      onClose={crops.cancel}
      title={PdfPageCropsCopy.title}
      primary={{
        label: kind === 'crop' || white ? PdfPageCropsCopy.crop : PdfPageCropsCopy.setBox,
        onPress: () => void submit(),
        disabled: busy,
      }}
      secondary={{
        label: PdfPageCropsCopy.reset,
        onPress: () => crops.reset(scope),
        disabled: busy,
      }}
    >
      <div className="grid grid-cols-2 gap-x-6 gap-y-2" data-pdf-crop-margins="">
        {SIDES.map((side) => (
          <div key={side} className="flex items-center justify-between gap-2 text-body">
            <label htmlFor={`${fieldId}-${side}`}>{PdfPageCropsCopy.sides[side]}</label>
            <span className="flex items-center gap-1 text-(--office-muted)">
              <input
                id={`${fieldId}-${side}`}
                type="text"
                inputMode="decimal"
                autoComplete="off"
                value={typed[side]}
                disabled={white}
                aria-invalid={refused === PdfPageCropsCopy.notANumber ? true : undefined}
                aria-describedby={refused ? `${unitId} ${problemId}` : unitId}
                onChange={(event) => {
                  setTyped((was) => ({ ...was, [side]: event.target.value }));
                  setRefused(null);
                }}
                className={FIELD}
              />
              <span aria-hidden="true">{PdfPageCropsCopy.unit}</span>
            </span>
          </div>
        ))}
        <span id={unitId} className="sr-only">
          {PdfPageCropsCopy.unitSaid}
        </span>
      </div>
      <label className="mt-3 flex min-h-row items-center gap-2 text-body pointer-coarse:min-h-11">
        <input
          type="checkbox"
          checked={white}
          onChange={(event) => {
            setWhite(event.target.checked);
            setRefused(null);
          }}
          className="size-icon-row accent-(--office-primary)"
        />
        {PdfPageCropsCopy.white}
      </label>
      <fieldset className="mt-3 grid gap-1" data-pdf-crop-scope="">
        <legend className="mb-1 text-body">{PdfPageCropsCopy.applyTo}</legend>
        {scopes.map((option) => (
          <label key={option} className={PAGES_OPTION}>
            <input
              type="radio"
              name={scopeName}
              value={option}
              className={PAGES_RADIO}
              checked={scope === option}
              onChange={() => setScope(option)}
            />
            {PdfPageCropsCopy.scopes[option]}
          </label>
        ))}
      </fieldset>
      <p className="mt-3 text-supporting text-(--office-muted)">{PdfPageCropsCopy.hidden}</p>
      <details className="mt-3">
        <summary className="cursor-pointer text-body text-(--office-ink)">
          {PdfPageCropsCopy.advanced}
        </summary>
        <div className="mt-2">
          <OfficeDialogSelect
            label={PdfPageCropsCopy.box}
            value={kind}
            options={PAGE_BOX_KINDS}
            onChange={chooseKind}
            disabled={white}
            labelOf={(option) => PdfPageCropsCopy.kinds[option]}
          />
        </div>
      </details>
      {refused ? (
        <p id={problemId} role="alert" className="mt-2 text-body text-(--office-error)">
          {refused}
        </p>
      ) : null}
    </OfficeDialog>
  );
}
