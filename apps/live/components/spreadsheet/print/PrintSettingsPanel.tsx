'use client';

// The print settings view's settings (docs/specs/029-sheets/files-and-print.md "Print"): what prints, the paper, its
// orientation, the scale, the margins, Set Custom Page Breaks, the formatting, the headers and footers, and the frozen
// lines repeated; each change redraws the pages at once. A custom number is kept within its bounds as it is typed.
import { useId, type ReactNode } from 'react';
import { Button, TextInput } from '@livedoc/ui';
import {
  PAPER_SIZES,
  PRINT_MARGIN_MAX_IN,
  PRINT_MARGINS_IN,
  PRINT_PERCENT_MAX,
  PRINT_PERCENT_MIN,
  printFieldOn,
  withPrintField,
  type PaperSize,
  type PrintField,
  type PrintMarginsIn,
  type ResolvedPrint,
} from '@livedoc/sheets';
import { OfficeDialogSelect } from '@/components/office/OfficeDialogFields';
import type { PrintWhat } from '@/lib/spreadsheet/print/print-document';
import { PrintCustomFields } from './PrintCustomFields';

const BOX = 'size-icon-row shrink-0 accent-(--office-primary)';
const OPTION = 'flex min-h-row items-center gap-2 text-body pointer-coarse:min-h-11';
const LEGEND = 'pb-1 text-supporting font-medium text-(--office-muted)';

export const PRINT_WHAT_LABELS: Record<PrintWhat, string> = {
  sheet: 'Current Sheet',
  workbook: 'Workbook',
  selection: 'Selected Cells',
};
export const PAPER_LABELS: Record<PaperSize, string> = {
  letter: 'Letter (8.5" x 11")',
  tabloid: 'Tabloid (11" x 17")',
  legal: 'Legal (8.5" x 14")',
  statement: 'Statement (5.5" x 8.5")',
  executive: 'Executive (7.25" x 10.5")',
  folio: 'Folio (8.5" x 13")',
  a3: 'A3 (29.7 cm x 42 cm)',
  a4: 'A4 (21 cm x 29.7 cm)',
  a5: 'A5 (14.8 cm x 21 cm)',
  b4: 'B4 (25 cm x 35.3 cm)',
  b5: 'B5 (17.6 cm x 25 cm)',
};
type ScaleChoice = 'normal' | 'width' | 'height' | 'page' | 'custom';
const SCALE_LABELS: Record<ScaleChoice, string> = {
  normal: 'Normal (100%)',
  width: 'Fit to Width',
  height: 'Fit to Height',
  page: 'Fit to Page',
  custom: 'Custom Number',
};
type MarginChoice = 'normal' | 'narrow' | 'wide' | 'custom';
const MARGIN_LABELS: Record<MarginChoice, string> = {
  normal: 'Normal',
  narrow: 'Narrow',
  wide: 'Wide',
  custom: 'Custom Numbers',
};
const FIELD_LABELS: Record<PrintField, string> = {
  pageNumbers: 'Page Numbers',
  title: 'Workbook Title',
  sheetName: 'Sheet Name',
  date: 'Current Date',
  time: 'Current Time',
};
const SIDES: readonly [keyof PrintMarginsIn, string][] = [
  ['t', 'Top'],
  ['b', 'Bottom'],
  ['l', 'Left'],
  ['r', 'Right'],
];

const clamp = (n: number, least: number, most: number) => Math.min(most, Math.max(least, n));

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-2 border-t border-(--office-line) px-4 py-3">
      <legend className={`${LEGEND} float-left w-full`}>{title}</legend>
      {children}
    </fieldset>
  );
}

function Check({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <label className={OPTION}>
      <input
        type="checkbox"
        className={BOX}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      {label}
    </label>
  );
}

function NumberField({
  label,
  value,
  least,
  most,
  step,
  onChange,
}: {
  label: string;
  value: number;
  least: number;
  most: number;
  step: number;
  onChange: (n: number) => void;
}) {
  return (
    <label className="flex items-center gap-2 text-body text-(--office-muted)">
      <span className="w-16">{label}</span>
      <TextInput
        type="number"
        inputMode="decimal"
        min={least}
        max={most}
        step={step}
        value={String(value)}
        className="w-24"
        onChange={(e) => {
          const n = Number(e.target.value);
          if (e.target.value !== '' && Number.isFinite(n)) onChange(clamp(n, least, most));
        }}
      />
    </label>
  );
}

export function PrintSettingsPanel({
  draft,
  onDraft,
  what,
  onWhat,
  selectionOffered,
  frozen,
  onSetBreaks,
}: {
  readonly draft: ResolvedPrint;
  readonly onDraft: (next: ResolvedPrint) => void;
  readonly what: PrintWhat;
  readonly onWhat: (next: PrintWhat) => void;
  readonly selectionOffered: boolean;
  /** Whether the open sheet freezes rows, columns: the repeat choices shown only then. */
  readonly frozen: { readonly rows: boolean; readonly cols: boolean };
  /** Opens the break view; absent where it is not offered (D598). */
  readonly onSetBreaks?: () => void;
}) {
  const ids = useId();
  const set = (patch: Partial<ResolvedPrint>) => onDraft({ ...draft, ...patch });
  const scale: ScaleChoice = typeof draft.scale === 'object' ? 'custom' : draft.scale;
  const margins: MarginChoice = typeof draft.margins === 'object' ? 'custom' : draft.margins;
  const customMargins =
    typeof draft.margins === 'object' ? draft.margins : PRINT_MARGINS_IN[draft.margins];
  const whats: PrintWhat[] = selectionOffered
    ? ['sheet', 'workbook', 'selection']
    : ['sheet', 'workbook'];
  return (
    <div className="flex flex-col pb-4">
      <div className="flex flex-col gap-2 px-4 py-3">
        <OfficeDialogSelect
          label="Print"
          value={what}
          options={whats}
          labelOf={(option) => PRINT_WHAT_LABELS[option]}
          onChange={onWhat}
        />
        <OfficeDialogSelect
          label="Paper Size"
          value={draft.paper}
          options={PAPER_SIZES}
          labelOf={(option) => PAPER_LABELS[option]}
          onChange={(paper) => set({ paper })}
        />
      </div>
      <Section title="Page Orientation">
        <div className="flex gap-4">
          {(['portrait', 'landscape'] as const).map((side) => (
            <label key={side} className={OPTION}>
              <input
                type="radio"
                name={`${ids}-orientation`}
                className={BOX}
                checked={draft.landscape === (side === 'landscape')}
                onChange={() => set({ landscape: side === 'landscape' })}
              />
              {side === 'landscape' ? 'Landscape' : 'Portrait'}
            </label>
          ))}
        </div>
      </Section>
      <Section title="Scale">
        <OfficeDialogSelect
          label="Scale"
          hideLabel
          value={scale}
          options={['normal', 'width', 'height', 'page', 'custom'] as const}
          labelOf={(option) => SCALE_LABELS[option]}
          onChange={(choice) => set({ scale: choice === 'custom' ? { percent: 100 } : choice })}
        />
        {typeof draft.scale === 'object' ? (
          <NumberField
            label="Percent"
            value={draft.scale.percent}
            least={PRINT_PERCENT_MIN}
            most={PRINT_PERCENT_MAX}
            step={1}
            onChange={(n) => set({ scale: { percent: Math.round(n) } })}
          />
        ) : null}
      </Section>
      <Section title="Margins">
        <OfficeDialogSelect
          label="Margins"
          hideLabel
          value={margins}
          options={['normal', 'narrow', 'wide', 'custom'] as const}
          labelOf={(option) => MARGIN_LABELS[option]}
          onChange={(choice) =>
            set({ margins: choice === 'custom' ? { ...customMargins } : choice })
          }
        />
        {typeof draft.margins === 'object'
          ? SIDES.map(([side, label]) => (
              <NumberField
                key={side}
                label={`${label} (in)`}
                value={customMargins[side]}
                least={0}
                most={PRINT_MARGIN_MAX_IN}
                step={0.05}
                onChange={(n) => set({ margins: { ...customMargins, [side]: n } })}
              />
            ))
          : null}
      </Section>
      {onSetBreaks ? (
        <div className="border-t border-(--office-line) px-4 py-3">
          <Button size="sm" variant="secondary" onClick={onSetBreaks}>
            Set Custom Page Breaks
          </Button>
        </div>
      ) : null}
      <Section title="Formatting">
        <Check label="Show Gridlines" checked={draft.grid} onChange={(grid) => set({ grid })} />
        <Check label="Show Notes" checked={draft.notes} onChange={(notes) => set({ notes })} />
        <p className={LEGEND}>Page Order</p>
        {(['down', 'over'] as const).map((order) => (
          <label key={order} className={OPTION}>
            <input
              type="radio"
              name={`${ids}-order`}
              className={BOX}
              checked={draft.order === order}
              onChange={() => set({ order })}
            />
            {order === 'down' ? 'Down, Then Over' : 'Over, Then Down'}
          </label>
        ))}
        <OfficeDialogSelect
          label="Horizontal"
          value={draft.align.h}
          options={['l', 'c', 'r'] as const}
          labelOf={(option) => ({ l: 'Left', c: 'Centre', r: 'Right' })[option]}
          onChange={(h) => set({ align: { ...draft.align, h } })}
        />
        <OfficeDialogSelect
          label="Vertical"
          value={draft.align.v}
          options={['t', 'm', 'b'] as const}
          labelOf={(option) => ({ t: 'Top', m: 'Middle', b: 'Bottom' })[option]}
          onChange={(v) => set({ align: { ...draft.align, v } })}
        />
      </Section>
      <Section title="Headers and Footers">
        {(Object.keys(FIELD_LABELS) as PrintField[]).map((field) => (
          <Check
            key={field}
            label={FIELD_LABELS[field]}
            checked={printFieldOn(draft, field)}
            onChange={(on) => onDraft(withPrintField(draft, field, on))}
          />
        ))}
        <PrintCustomFields draft={draft} onDraft={onDraft} />
        {frozen.rows ? (
          <Check
            label="Repeat Frozen Rows"
            checked={draft.repeatRows}
            onChange={(repeatRows) => set({ repeatRows })}
          />
        ) : null}
        {frozen.cols ? (
          <Check
            label="Repeat Frozen Columns"
            checked={draft.repeatCols}
            onChange={(repeatCols) => set({ repeatCols })}
          />
        ) : null}
      </Section>
    </div>
  );
}
