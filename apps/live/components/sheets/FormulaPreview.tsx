'use client';

// The formula result preview (docs/specs/029-sheets/grid-and-editing.md "Formulas", D816): what the formula being
// typed gives now, drawn in its cell's format, above the cell or at the formula bar's right end. F9 hides it.
import { displayValue, previewFormula } from '@livedoc/sheets';
import { readWorkbook } from './read-workbook';
import { useSheetController } from './sheet-controller';
import { useFormulaPreviewHidden } from './formula-preview-pref';

export function FormulaPreview({ place }: { place: 'cell' | 'bar' }) {
  const c = useSheetController();
  const hidden = useFormulaPreviewHidden();
  const e = c.editing;
  const draft = e?.draft ?? '';
  if (!e || hidden || !draft.startsWith('=')) return null;
  const shown = readWorkbook(c.version, () => {
    const value = previewFormula(c.workbook, c.sheet.id, { r: e.r, c: e.c }, draft);
    if (value === null) return null;
    const rowId = c.sheet.layout.rows[e.r];
    const colId = c.sheet.layout.cols[e.c];
    const format = rowId && colId ? c.sheet.cells.get(`${rowId}:${colId}`)?.format : undefined;
    return displayValue(value, format, c.locale);
  });
  if (!shown) return null;
  return (
    <output
      aria-label="Result preview"
      aria-live="off"
      title="Result preview (F9 hides it)"
      className={
        place === 'cell'
          ? 'absolute bottom-full left-0 z-20 mb-1 max-w-80 truncate rounded-control border px-2 py-0.5 text-supporting shadow'
          : 'absolute right-1 top-1 z-10 max-w-60 truncate rounded-control border px-2 py-0.5 text-supporting'
      }
      style={{
        backgroundColor: c.palette.surface,
        borderColor: c.palette.border,
        color: shown.kind === 'error' ? '#dc2626' : c.palette.text,
      }}
    >
      {shown.text}
    </output>
  );
}
