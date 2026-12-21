'use client';

// A built text field's Validate and Calculate tabs (docs/specs/035-pdf-documents/building-fields.md "Properties"):
// Validate, a value at least n, at most m, or both, for a field formatted as a number or a percentage; Calculate,
// none, the sum, product, average, minimum or maximum of the fields ticked, or a simple formula, checked as it is
// taken. Bounds and the formula are taken by Enter or by leaving them. A locked field's are dimmed.
import { useState } from 'react';
import { lucideTextCursorInput } from '@livedoc/icons/lucide';
import { CompactEmptyState, lucideGlyph } from '@livedoc/ui';
import {
  PDF_FORMULA_MAX_CHARS,
  type BuiltField,
  type SimpleFunction,
} from '@livedoc/pdf-documents';
import { PANEL_LABEL, PanelListField } from '@/components/text-document/TextDocumentPanelFields';
import type { PdfFieldProperties } from '@/lib/pdf-document/usePdfFieldProperties';
import { PanelCheck, PanelTextField } from './PdfFieldPanelControls';

const TextFieldIcon = lucideGlyph(lucideTextCursorInput, 16);

/** Why a bound typed was refused. */
export const BOUND_COPY = 'Enter a number, or leave it empty.';
export const BOUNDS_COPY = 'The least is more than the most.';
/** What a formula is, said under it. */
export const FORMULA_COPY =
  'Field names, numbers and + - * / ( ); put \\ before a space in a name.';
/** What a calculation of no field ticked says. */
export const NO_FIELDS_COPY = 'Tick the fields it reads.';

type Kind = 'none' | SimpleFunction | 'formula';
const KINDS: readonly (readonly [Kind, string])[] = [
  ['none', 'None'],
  ['SUM', 'Sum'],
  ['PRD', 'Product'],
  ['AVG', 'Average'],
  ['MIN', 'Minimum'],
  ['MAX', 'Maximum'],
  ['formula', 'Simple formula'],
];

/** A bound typed: null for none, undefined where it is no number. */
function boundOf(typed: string): number | null | undefined {
  const trimmed = typed.trim();
  if (trimmed === '') return null;
  const number = Number(trimmed);
  return /^-?(\d+\.?\d*|\.\d+)$/.test(trimmed) && Number.isFinite(number) ? number : undefined;
}

type Props = {
  properties: PdfFieldProperties;
  selected: NonNullable<PdfFieldProperties['field']>;
  text: Extract<BuiltField, { type: 'text' }>;
};

export function PdfFieldValidateFields({ properties, selected, text }: Props) {
  const locked = selected.general.locked;
  const range = text.range ?? { least: null, most: null };
  const [problem, setProblem] = useState<string | null>(null);
  const take = (which: 'least' | 'most', typed: string) => {
    const bound = boundOf(typed);
    if (bound === undefined) return setProblem(BOUND_COPY);
    const next = { ...range, [which]: bound };
    if (next.least !== null && next.most !== null && next.least > next.most)
      return setProblem(BOUNDS_COPY);
    setProblem(null);
    properties.setRange(next.least === null && next.most === null ? null : next);
  };
  const shown = (bound: number | null) => (bound === null ? '' : String(bound));
  return (
    <>
      <PanelTextField
        key={`least ${selected.id} ${range.least}`}
        label="At least"
        shown={shown(range.least)}
        most={32}
        disabled={locked}
        problem={null}
        onTake={(typed) => {
          if (typed !== shown(range.least)) take('least', typed);
        }}
      />
      <PanelTextField
        key={`most ${selected.id} ${range.most}`}
        label="At most"
        shown={shown(range.most)}
        most={32}
        disabled={locked}
        problem={problem}
        onTake={(typed) => {
          if (typed !== shown(range.most)) take('most', typed);
        }}
      />
    </>
  );
}

export function PdfFieldCalculateFields({ properties, selected, text }: Props) {
  const locked = selected.general.locked;
  const { calculation } = text;
  // A function chosen before any field is ticked: written once one is.
  const [pending, setPending] = useState<SimpleFunction | null>(null);
  const kind: Kind = calculation
    ? calculation.kind === 'formula'
      ? 'formula'
      : calculation.fn
    : (pending ?? 'none');
  const ticked = calculation?.kind === 'simple' ? calculation.fields : [];
  // A field of the file's calculation may read a field by a name no text field has: shown ticked, as the file names it.
  const readable = [...new Set([...properties.textFields, ...ticked])];
  const [formulaShown, setFormulaShown] = useState(kind === 'formula');
  const choose = (next: Kind) => {
    setFormulaShown(next === 'formula');
    if (next === 'none') {
      setPending(null);
      return properties.setCalculation(null);
    }
    if (next === 'formula') return setPending(null);
    if (ticked.length === 0) return setPending(next);
    properties.setCalculation({ kind: 'simple', fn: next, fields: ticked });
  };
  const tick = (name: string, on: boolean) => {
    const fn = kind !== 'none' && kind !== 'formula' ? kind : null;
    if (!fn) return;
    const fields = on ? [...ticked, name] : ticked.filter((each) => each !== name);
    if (fields.length === 0) {
      setPending(fn);
      return properties.setCalculation(null);
    }
    properties.setCalculation({ kind: 'simple', fn, fields });
  };
  // Simple formula chosen shows the formula until another is chosen, the calculation held until one is taken.
  const shownKind: Kind = formulaShown ? 'formula' : kind;
  return (
    <>
      <PanelListField
        label="Calculation"
        value={shownKind}
        options={KINDS}
        disabled={locked}
        onChoose={choose}
      />
      {shownKind === 'formula' ? (
        <PanelTextField
          key={`formula ${selected.id} ${calculation?.kind === 'formula' ? calculation.formula : ''}`}
          label="Formula"
          shown={calculation?.kind === 'formula' ? calculation.formula : ''}
          most={PDF_FORMULA_MAX_CHARS}
          disabled={locked}
          problem={properties.formulaRefused}
          note={FORMULA_COPY}
          onTake={properties.setFormula}
        />
      ) : shownKind !== 'none' ? (
        <div role="group" aria-labelledby={`${selected.id}-reads`} className="flex flex-col">
          <span id={`${selected.id}-reads`} className={PANEL_LABEL}>
            Fields it reads
          </span>
          {readable.length === 0 ? (
            <CompactEmptyState
              size="small"
              icon={<TextFieldIcon />}
              title="No other text field yet."
              description="Add a text field; a calculation reads it here."
            />
          ) : (
            readable.map((name) => (
              <PanelCheck
                key={name}
                checked={ticked.includes(name)}
                disabled={locked}
                onCheck={(on) => tick(name, on)}
              >
                {name}
              </PanelCheck>
            ))
          )}
          {ticked.length === 0 ? (
            <p className="text-supporting text-(--office-muted)">{NO_FIELDS_COPY}</p>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
