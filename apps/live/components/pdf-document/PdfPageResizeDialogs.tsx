'use client';

// Resizing pages' dialogs (docs/specs/035-pdf-documents/organising-pages.md "Rotating, cropping and resizing": Resize,
// "Errors"): Resize pages, a standard size or a custom one in millimetres, portrait or landscape, which pages it
// applies to, and whether the content keeps its size or is scaled to fit; on a signed file Editing's question first (signing.md "Changes
// after a signature"); and a polite status saying what was resized.
import { useId, useState } from 'react';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import { OfficeDialogSelect } from '@/components/office/OfficeDialogFields';
import { PdfPageCropsCopy } from '@/lib/pdf-document/usePdfPageCrops';
import type { PdfCropScope } from '@/lib/pdf-document/pdf-page-crop';
import {
  PDF_PAGE_SIZES,
  pdfPageSizeNamed,
  pdfSizeShown,
  type PdfPageSizeName,
} from '@/lib/pdf-document/pdf-page-resize';
import {
  PdfPageResizesCopy,
  type PdfPageResizes,
  type PdfResizeAsking,
  type PdfResizeContent,
} from '@/lib/pdf-document/usePdfPageResizes';
import { PdfEditAnywayDialog } from './PdfEditAnywayDialog';
import { PAGES_OPTION, PAGES_RADIO } from './PdfPagesChoice';

type SizeChoice = PdfPageSizeName | 'Custom';

const CHOICES: readonly SizeChoice[] = [...PDF_PAGE_SIZES.map(({ name }) => name), 'Custom'];

const FIELD =
  'block h-field w-20 rounded-control border border-(--office-line) bg-transparent px-2 text-body text-(--office-ink) tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus) disabled:opacity-40 pointer-coarse:h-11 pointer-coarse:text-base';

/** A side typed: a number of millimetres, a comma read as a point; NaN where it is none. */
const sideOf = (typed: string): number =>
  typed.trim() === '' ? Number.NaN : Number(typed.trim().replace(',', '.'));

export function PdfPageResizeDialogs({
  resizes,
  keepsVersions,
}: {
  resizes: PdfPageResizes;
  // Whether version history can take a scaling back: in the room, not in This Browser.
  keepsVersions: boolean;
}) {
  return (
    <>
      {resizes.asking ? (
        <ResizePagesDialog
          resizes={resizes}
          asking={resizes.asking}
          keepsVersions={keepsVersions}
        />
      ) : null}
      <PdfEditAnywayDialog
        sentence={resizes.invalidating}
        onEditAnyway={resizes.editAnyway}
        onCancel={resizes.cancel}
      />
      <p aria-live="polite" aria-atomic="true" className="sr-only" data-pdf-pages-resized-said="">
        {resizes.said}
      </p>
    </>
  );
}

function ResizePagesDialog({
  resizes,
  asking,
  keepsVersions,
}: {
  resizes: PdfPageResizes;
  asking: PdfResizeAsking;
  keepsVersions: boolean;
}) {
  const scopeName = useId();
  const turnName = useId();
  const fieldId = useId();
  const problemId = useId();
  const named = pdfPageSizeNamed(asking.size);
  const scopes: readonly PdfCropScope[] = [
    asking.chosen.length > 0 ? 'selected' : 'page',
    'all',
    'odd',
    'even',
  ];
  const contentName = useId();
  const contentNote = useId();
  const [content, setContent] = useState<PdfResizeContent>('keep');
  const [scope, setScope] = useState<PdfCropScope>(scopes[0]!);
  const [choice, setChoice] = useState<SizeChoice>(named?.name ?? 'Custom');
  const [landscape, setLandscape] = useState(
    named ? named.landscape : asking.size[0] > asking.size[1],
  );
  const [typed, setTyped] = useState(() => pdfSizeShown(asking.size).map(String));
  const [refused, setRefused] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // A problem with the size is said of its fields; one with the scaling is not theirs.
  const badSide = refused === PdfPageResizesCopy.outOfBounds;
  // A standard size shows its sides, the long one down unless landscape.
  const standard = PDF_PAGE_SIZES.find(({ name }) => name === choice);
  const shown: string[] = standard
    ? pdfSizeShown(landscape ? [standard.size[1], standard.size[0]] : standard.size).map(String)
    : typed;

  const turn = (next: boolean) => {
    if (next === landscape) return;
    setLandscape(next);
    if (!standard) setTyped(([width = '', height = '']) => [height, width]);
  };

  const submit = async () => {
    const [width, height] = shown.map(sideOf) as [number, number];
    setBusy(true);
    const answer = await resizes.resize([width, height], scope, content);
    setBusy(false);
    setRefused(answer);
  };

  return (
    <OfficeDialog
      open
      onClose={() => {
        if (!busy) resizes.cancel();
      }}
      title={PdfPageResizesCopy.title}
      primary={{
        label: busy ? PdfPageResizesCopy.resizing : PdfPageResizesCopy.action,
        onPress: () => void submit(),
        disabled: busy,
      }}
    >
      <OfficeDialogSelect
        label={PdfPageResizesCopy.size}
        value={choice}
        options={CHOICES}
        onChange={(next) => {
          if (next === 'Custom') setTyped(shown);
          setChoice(next);
          setRefused(null);
        }}
      />
      <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
        {(['width', 'height'] as const).map((side, at) => (
          <div key={side} className="flex items-center gap-2 text-body">
            <label htmlFor={`${fieldId}-${side}`}>{PdfPageResizesCopy[side]}</label>
            <span className="flex items-center gap-1 text-(--office-muted)">
              <input
                id={`${fieldId}-${side}`}
                type="text"
                inputMode="decimal"
                autoComplete="off"
                value={shown[at]}
                disabled={choice !== 'Custom'}
                aria-invalid={badSide ? true : undefined}
                aria-describedby={badSide ? problemId : undefined}
                onChange={(event) => {
                  const value = event.target.value;
                  setTyped((was) => (at === 0 ? [value, was[1] ?? ''] : [was[0] ?? '', value]));
                  setRefused(null);
                }}
                className={FIELD}
              />
              <span aria-hidden="true">{PdfPageCropsCopy.unit}</span>
            </span>
          </div>
        ))}
      </div>
      <fieldset className="mt-3 flex gap-6" data-pdf-resize-orientation="">
        <legend className="sr-only">{PdfPageResizesCopy.orientation}</legend>
        {([false, true] as const).map((wide) => (
          <label key={String(wide)} className={PAGES_OPTION}>
            <input
              type="radio"
              name={turnName}
              className={PAGES_RADIO}
              checked={landscape === wide}
              onChange={() => turn(wide)}
            />
            {wide ? PdfPageResizesCopy.landscape : PdfPageResizesCopy.portrait}
          </label>
        ))}
      </fieldset>
      <fieldset className="mt-3 grid gap-1" data-pdf-resize-scope="">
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
      {resizes.fits ? (
        <fieldset className="mt-3" aria-describedby={contentNote} data-pdf-resize-content="">
          <legend className="mb-1 text-body">{PdfPageResizesCopy.content}</legend>
          <div className="flex gap-6">
            {(['keep', 'fit'] as const).map((option) => (
              <label key={option} className={PAGES_OPTION}>
                <input
                  type="radio"
                  name={contentName}
                  value={option}
                  className={PAGES_RADIO}
                  checked={content === option}
                  onChange={() => {
                    setContent(option);
                    setRefused(null);
                  }}
                />
                {PdfPageResizesCopy[option]}
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}
      <p id={contentNote} className="mt-2 text-supporting text-(--office-muted)">
        {content === 'keep'
          ? PdfPageResizesCopy.kept
          : keepsVersions
            ? PdfPageResizesCopy.scaled
            : PdfPageResizesCopy.scaledHere}
      </p>
      {refused ? (
        <p id={problemId} role="alert" className="mt-2 text-body text-(--office-error)">
          {refused}
        </p>
      ) : null}
    </OfficeDialog>
  );
}
