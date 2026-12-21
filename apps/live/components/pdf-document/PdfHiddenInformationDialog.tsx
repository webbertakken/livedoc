'use client';

// Tools > Protect > Remove hidden information's dialog (docs/specs/035-pdf-documents/redaction-and-protection.md "Its
// dialog"): "Looking for hidden information…" while the engine searches; then a row a kind, its tick, how many were
// found and where, and what removing does; Marks and comments' Remove or Flatten, Metadata's Keep the title; the
// consequences before the buttons; Remove dimmed while nothing is ticked, focus on Cancel.
import { useId, useState } from 'react';
import {
  HIDDEN_KINDS,
  HiddenInformation,
  type HiddenFound,
  type HiddenKind,
  type HiddenMarksRemoval,
} from '@livedoc/pdf-documents';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import {
  foundText,
  HIDDEN_COPY as COPY,
  HIDDEN_ROWS,
  pagesText,
} from '@/lib/pdf-document/pdf-hidden-information';
import type { PdfHiddenRemoving } from '@/lib/pdf-document/usePdfHiddenInformation';
import { PdfEditAnywayDialog } from './PdfEditAnywayDialog';
import { PAGES_OPTION, PAGES_RADIO } from './PdfPagesChoice';

const NOTE = 'text-supporting text-(--office-muted)';

/** The rows and their choices, ticked as the spec starts them. */
function HiddenRows({
  found,
  busy,
  onRemove,
  onCancel,
}: {
  found: HiddenFound;
  busy: boolean;
  onRemove: PdfHiddenRemoving['remove'];
  onCancel: () => void;
}) {
  const marksName = useId();
  const rowId = useId();
  const [ticked, setTicked] = useState<ReadonlySet<HiddenKind>>(() =>
    HiddenInformation.ticked(found),
  );
  const [marks, setMarks] = useState<HiddenMarksRemoval>('remove');
  const [keepTitle, setKeepTitle] = useState(true);
  const chosen = HIDDEN_KINDS.filter((kind) => ticked.has(kind));
  const toggle = (kind: HiddenKind, on: boolean) => {
    const next = new Set(ticked);
    if (on) next.add(kind);
    else next.delete(kind);
    setTicked(next);
  };
  return (
    <OfficeDialog
      helpArticle="pdfTools"
      open
      wide
      onClose={onCancel}
      title={COPY.title}
      cancelFirst
      primary={{
        label: busy ? COPY.removing : COPY.remove,
        onPress: () => onRemove({ kinds: new Set(chosen), marks, keepTitle }),
        disabled: busy || chosen.filter((kind) => !HiddenInformation.always(kind)).length === 0,
      }}
    >
      <div className="grid max-h-[60vh] min-h-0 gap-3 overflow-y-auto pe-1" data-pdf-hidden="">
        {HIDDEN_KINDS.map((kind) => {
          const finding = found[kind];
          const named = HiddenInformation.pagesNamed(finding);
          const where = pagesText(named.pages, named.more);
          const listedOnly = HiddenInformation.listedOnly(kind);
          return (
            <fieldset key={kind} className="grid gap-1" disabled={busy} data-pdf-hidden-row={kind}>
              <div className={`${PAGES_OPTION} items-start`}>
                {listedOnly ? (
                  // No tick: the room a tick takes keeps the name in line with the others.
                  <span aria-hidden="true" className={PAGES_RADIO} />
                ) : (
                  <input
                    id={`${rowId}-${kind}`}
                    type="checkbox"
                    className={`${PAGES_RADIO} mt-1`}
                    checked={ticked.has(kind)}
                    disabled={!HiddenInformation.tickable(found, kind)}
                    aria-describedby={`${rowId}-${kind}-note`}
                    onChange={(event) => toggle(kind, event.target.checked)}
                  />
                )}
                <div className="grid">
                  {listedOnly ? (
                    <span>{HIDDEN_ROWS[kind].name}</span>
                  ) : (
                    <label htmlFor={`${rowId}-${kind}`}>{HIDDEN_ROWS[kind].name}</label>
                  )}
                  <span id={`${rowId}-${kind}-note`} className={NOTE}>
                    {foundText(finding.count)}
                    {where ? `. ${where}` : ''}. {HIDDEN_ROWS[kind].does}
                  </span>
                </div>
              </div>
              {kind === 'marks' && ticked.has('marks') ? (
                <div role="radiogroup" aria-label={COPY.marksChoice} className="flex gap-4 ps-6">
                  {(['remove', 'flatten'] as const).map((choice) => (
                    <label key={choice} className={PAGES_OPTION}>
                      <input
                        type="radio"
                        name={marksName}
                        className={PAGES_RADIO}
                        checked={marks === choice}
                        onChange={() => setMarks(choice)}
                      />
                      {choice === 'remove' ? COPY.remove : COPY.flatten}
                    </label>
                  ))}
                </div>
              ) : null}
              {kind === 'metadata' && ticked.has('metadata') ? (
                <label className={`${PAGES_OPTION} ps-6`}>
                  <input
                    type="checkbox"
                    className={PAGES_RADIO}
                    checked={keepTitle}
                    onChange={(event) => setKeepTitle(event.target.checked)}
                  />
                  {COPY.keepTitle}
                </label>
              ) : null}
            </fieldset>
          );
        })}
      </div>
      <p className="mt-4 text-body">{COPY.consequence}</p>
      <p className={`mt-2 ${NOTE}`}>{COPY.copies}</p>
    </OfficeDialog>
  );
}

export function PdfHiddenInformationDialog({ removing }: { removing: PdfHiddenRemoving }) {
  const { phase, found } = removing;
  if (removing.invalidating)
    return (
      <PdfEditAnywayDialog
        sentence={removing.invalidating}
        onEditAnyway={removing.editAnyway}
        onCancel={removing.keepSigned}
      />
    );
  if (phase === 'finding')
    return (
      <OfficeDialog open onClose={removing.cancel} title={COPY.title}>
        <p role="status" className="text-body">
          {COPY.finding}
        </p>
      </OfficeDialog>
    );
  if (!found || phase === null) return null;
  return (
    <HiddenRows
      found={found}
      busy={phase === 'removing'}
      onRemove={removing.remove}
      onCancel={removing.cancel}
    />
  );
}
