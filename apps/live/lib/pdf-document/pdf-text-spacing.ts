// The Spacing panel's fields (docs/specs/035-pdf-documents/editing-text.md "Formatting", "The Spacing panel"): line
// spacing, space before and after a paragraph, character spacing and horizontal scale, of the caret's box. Line and
// paragraph spacing are the box's own; character spacing and scale are its characters', read from the selection or the
// character before the caret and shown as nothing where it mixes two. Pure: plain values only.
import {
  PDF_TEXT_LINE_SPACING_MAX,
  PDF_TEXT_LINE_SPACING_MIN,
  PDF_TEXT_PARAGRAPH_SPACING_MAX,
  PDF_TEXT_SCALE_MAX,
  PDF_TEXT_SCALE_MIN,
  PDF_TEXT_SPACING_MAX,
  PDF_TEXT_SPACING_MIN,
  type BoxFormat,
  type BoxRun,
} from '@livedoc/pdf-documents';

/** A field of the panel: a box format's or a run format's of the same name. */
export type SpacingField = 'lineSpacing' | 'before' | 'after' | 'spacing' | 'scale';

export type SpacingFieldSpec = {
  readonly field: SpacingField;
  readonly label: string;
  /** What the number counts, short, after the field. */
  readonly unit: string;
  /** What the number counts, in words, as assistive technology reads it. */
  readonly unitName: string;
  readonly min: number;
  readonly max: number;
  /** What no format of it is: the value an emptied field reads; null for the line spacing measured. */
  readonly own: number | null;
  /** Whether the whole box takes it, or its characters. */
  readonly of: 'box' | 'characters';
};

/** The panel's fields, in its order: the box's, then its characters'. */
export const SPACING_FIELDS: readonly SpacingFieldSpec[] = [
  {
    field: 'lineSpacing',
    label: 'Line spacing',
    unit: '×',
    unitName: 'times single',
    min: PDF_TEXT_LINE_SPACING_MIN,
    max: PDF_TEXT_LINE_SPACING_MAX,
    own: null,
    of: 'box',
  },
  {
    field: 'before',
    label: 'Space before',
    unit: 'pt',
    unitName: 'points',
    min: 0,
    max: PDF_TEXT_PARAGRAPH_SPACING_MAX,
    own: 0,
    of: 'box',
  },
  {
    field: 'after',
    label: 'Space after',
    unit: 'pt',
    unitName: 'points',
    min: 0,
    max: PDF_TEXT_PARAGRAPH_SPACING_MAX,
    own: 0,
    of: 'box',
  },
  {
    field: 'spacing',
    label: 'Character spacing',
    unit: '/1000 em',
    unitName: 'thousandths of an em',
    min: PDF_TEXT_SPACING_MIN,
    max: PDF_TEXT_SPACING_MAX,
    own: 0,
    of: 'characters',
  },
  {
    field: 'scale',
    label: 'Horizontal scale',
    unit: '%',
    unitName: 'per cent',
    min: PDF_TEXT_SCALE_MIN,
    max: PDF_TEXT_SCALE_MAX,
    own: 100,
    of: 'characters',
  },
];

/** (default) What an unset line spacing reads: the leading the box was measured with. */
export const LINE_SPACING_MEASURED = 'Auto';

/** Each field's value as shown; null shows nothing: a line spacing never set, or characters that mix two. */
export type SpacingShown = Readonly<Record<SpacingField, number | null>>;

/** What the panel shows for the caret's box: its format, and the one value its read runs hold or null. */
export function spacingShown(
  format: BoxFormat | undefined,
  common: <T>(of: (run: BoxRun) => T) => T | null,
): SpacingShown {
  return {
    lineSpacing: format?.lineSpacing ?? null,
    before: format?.before ?? 0,
    after: format?.after ?? 0,
    spacing: common((run) => run.format?.spacing ?? 0),
    scale: common((run) => run.format?.scale ?? 100),
  };
}

/** A value as the field writes it: at most two decimals, no trailing zeros; nothing for null. */
export const spacingText = (value: number | null): string =>
  value === null ? '' : String(Number(value.toFixed(2)));

/**
 * A typed value as the field gives it: a number brought into the field's range and to two decimals, a decimal comma
 * read as a point; the field's own for an emptied field; undefined where it is no number at all.
 */
export function spacingTyped(spec: SpacingFieldSpec, typed: string): number | null | undefined {
  const trimmed = typed.trim().replace(',', '.');
  if (trimmed === '') return spec.own;
  const value = Number(trimmed);
  if (!Number.isFinite(value)) return undefined;
  return Number(Math.min(spec.max, Math.max(spec.min, value)).toFixed(2));
}

/** A field's unit and range in words: "points, 0 to 400". */
export const spacingRange = (spec: SpacingFieldSpec): string =>
  `${spec.unitName}, ${spec.min.toLocaleString('en-GB')} to ${spec.max.toLocaleString('en-GB')}`;
