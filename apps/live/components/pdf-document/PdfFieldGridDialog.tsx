'use client';

// Create multiple copies' dialog (docs/specs/035-pdf-documents/building-fields.md "Arranging fields": The copies'
// grid): Across and Down, how many the grid holds each way, and the gaps between them in millimetres; Make copies
// fills the grid, dimmed while it holds the selection alone. A refusal is said under the field it is about, or under
// the fields where it is the grid's.
import { useId, useState } from 'react';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import {
  FIELD_GRID_FORM,
  PdfFieldGridCopy,
  type PdfFieldGrid,
  type PdfFieldGridForm,
  type PdfFieldGridProblem,
} from '@/lib/pdf-document/usePdfFieldCopies';

const FIELD =
  'block h-field w-20 rounded-control border border-(--office-line) bg-transparent px-2 text-body text-(--office-ink) tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus) pointer-coarse:h-11 pointer-coarse:text-base';
const LABEL = 'flex items-center gap-2 text-body';

/** The dialog's fields, in the order asked: a count, or a gap in millimetres. */
const FIELDS: readonly { readonly key: keyof PdfFieldGridForm; readonly gap: boolean }[] = [
  { key: 'across', gap: false },
  { key: 'down', gap: false },
  { key: 'gapAcross', gap: true },
  { key: 'gapDown', gap: true },
];

export function PdfFieldGridDialog({ grid }: { grid: PdfFieldGrid }) {
  return grid.asking ? <GridDialog grid={grid} /> : null;
}

function GridDialog({ grid }: { grid: PdfFieldGrid }) {
  const id = useId();
  const [form, setForm] = useState<PdfFieldGridForm>(FIELD_GRID_FORM);
  const [problem, setProblem] = useState<PdfFieldGridProblem | null>(null);
  // One cell is the selection alone: nothing to make.
  const one = form.across.trim() === '1' && form.down.trim() === '1';

  return (
    <OfficeDialog
      open
      onClose={grid.cancel}
      title={PdfFieldGridCopy.title}
      primary={{
        label: PdfFieldGridCopy.action,
        onPress: () => setProblem(grid.make(form)),
        disabled: one,
      }}
    >
      <div className="grid grid-cols-2 gap-3">
        {FIELDS.map(({ key, gap }) => {
          const wrong = problem?.field === key;
          return (
            <label key={key} className={LABEL}>
              <span className="w-24">{PdfFieldGridCopy[key]}</span>
              <input
                className={FIELD}
                inputMode={gap ? 'decimal' : 'numeric'}
                autoComplete="off"
                value={form[key]}
                aria-invalid={wrong ? true : undefined}
                aria-describedby={wrong ? `${id}-problem` : undefined}
                data-pdf-field-grid={key}
                onChange={(event) => {
                  setForm({ ...form, [key]: event.target.value });
                  setProblem(null);
                }}
              />
              {gap ? (
                <span aria-hidden="true" className="text-(--office-muted)">
                  {PdfFieldGridCopy.unit}
                </span>
              ) : null}
            </label>
          );
        })}
      </div>
      {problem ? (
        <p id={`${id}-problem`} role="alert" className="mt-3 text-body text-(--office-error)">
          {problem.words}
        </p>
      ) : null}
    </OfficeDialog>
  );
}
