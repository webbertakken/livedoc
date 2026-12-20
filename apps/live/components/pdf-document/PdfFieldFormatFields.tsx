'use client';

// A built field's Format tab (docs/specs/035-pdf-documents/building-fields.md "Properties": Format): a text field's
// None, Number (decimals, separator style, negatives, currency and its side), Percentage (decimals, separator style),
// Time (its pattern) or Special (zip code, zip + 4, phone number, social security number, or an input mask); a date
// field's pattern. Each applies at once, the mask when Enter is pressed or the field is left. A locked field's format
// is dimmed.
import {
  BUILT_FIELD_CURRENCIES,
  BUILT_FIELD_DATE_PATTERNS,
  BUILT_FIELD_FORMAT_STARTS,
  BUILT_FIELD_MAX_DECIMALS,
  BUILT_FIELD_SEPARATORS,
  BUILT_FIELD_SPECIALS,
  BUILT_FIELD_TIME_PATTERNS,
  PDF_FIELD_NAME_MAX_CHARS,
  type BuiltFieldFormat,
  type BuiltFieldSeparator,
  type BuiltFieldSpecial,
} from '@livedoc/pdf-documents';
import { PanelListField } from '@/components/text-document/TextDocumentPanelFields';
import type { PdfFieldProperties } from '@/lib/pdf-document/usePdfFieldProperties';
import { PanelTextField } from './PdfFieldPanelControls';

type Category = 'none' | 'number' | 'percent' | 'time' | 'special';
const CATEGORIES: readonly (readonly [Category, string])[] = [
  ['none', 'None'],
  ['number', 'Number'],
  ['percent', 'Percentage'],
  ['time', 'Time'],
  ['special', 'Special'],
];
const SEPARATOR_NAMES: Readonly<Record<BuiltFieldSeparator, string>> = {
  0: '1,234.56',
  1: '1234.56',
  2: '1.234,56',
  3: '1234,56',
  4: "1'234.56",
};
const SEPARATORS = BUILT_FIELD_SEPARATORS.map(
  (each) => [String(each), SEPARATOR_NAMES[each]] as const,
);
const NEGATIVES = [
  ['0', '-1,234.01'],
  ['2', '(1,234.01)'],
] as const;
const DECIMALS = Array.from(
  { length: BUILT_FIELD_MAX_DECIMALS + 1 },
  (_, n) => [String(n), String(n)] as const,
);
const CURRENCIES = BUILT_FIELD_CURRENCIES.map((each) => [each || 'none', each || 'None'] as const);
const SIDES = [
  ['before', 'Before the number'],
  ['after', 'After the number'],
] as const;
const SPECIAL_NAMES: Readonly<Record<BuiltFieldSpecial | 'mask', string>> = {
  zip: 'Zip code',
  zip4: 'Zip+4',
  phone: 'Phone number',
  ssn: 'Social security number',
  mask: 'Input mask',
};
const SPECIALS = [...BUILT_FIELD_SPECIALS, 'mask' as const].map(
  (each) => [each, SPECIAL_NAMES[each]] as const,
);
const TIMES = BUILT_FIELD_TIME_PATTERNS.map((each) => [each, each] as const);
const DATES = BUILT_FIELD_DATE_PATTERNS.map((each) => [each, each] as const);

/** What the input mask's characters mean, said under it. */
export const MASK_COPY = '9 a digit, A a letter, O a letter or digit, X any character.';

const categoryOf = (format: BuiltFieldFormat | null): Category =>
  !format ? 'none' : format.kind === 'mask' ? 'special' : format.kind;

export function PdfFieldFormatFields({
  properties,
  selected,
}: {
  properties: PdfFieldProperties;
  selected: NonNullable<PdfFieldProperties['field']>;
}) {
  const { field, id } = selected;
  const locked = selected.general.locked;
  if (field.type === 'date')
    return (
      <PanelListField
        label="Date pattern"
        value={field.datePattern ?? BUILT_FIELD_DATE_PATTERNS[0]}
        options={DATES}
        disabled={locked}
        onChoose={properties.setDatePattern}
      />
    );
  const format = field.format ?? null;
  const set = properties.setFormat;
  return (
    <>
      <PanelListField
        label="Category"
        value={categoryOf(format)}
        options={CATEGORIES}
        disabled={locked}
        onChoose={(category) =>
          set(category === 'none' ? null : BUILT_FIELD_FORMAT_STARTS[category])
        }
      />
      {format && (format.kind === 'number' || format.kind === 'percent') ? (
        <>
          <PanelListField
            label="Decimals"
            value={String(format.decimals)}
            options={DECIMALS}
            disabled={locked}
            onChoose={(decimals) => set({ ...format, decimals: Number(decimals) })}
          />
          <PanelListField
            label="Separator style"
            value={String(format.separator)}
            options={SEPARATORS}
            disabled={locked}
            onChoose={(separator) =>
              set({ ...format, separator: Number(separator) as BuiltFieldSeparator })
            }
          />
        </>
      ) : null}
      {format?.kind === 'number' ? (
        <>
          <PanelListField
            label="Negatives"
            value={String(format.negatives)}
            options={NEGATIVES}
            disabled={locked}
            onChoose={(negatives) => set({ ...format, negatives: negatives === '2' ? 2 : 0 })}
          />
          <PanelListField
            label="Currency"
            value={format.currency || 'none'}
            options={CURRENCIES}
            disabled={locked}
            onChoose={(currency) =>
              set({ ...format, currency: currency === 'none' ? '' : currency })
            }
          />
          {format.currency ? (
            <PanelListField
              label="Currency side"
              value={format.currencyFirst ? 'before' : 'after'}
              options={SIDES}
              disabled={locked}
              onChoose={(side) => set({ ...format, currencyFirst: side === 'before' })}
            />
          ) : null}
        </>
      ) : null}
      {format?.kind === 'time' ? (
        <PanelListField
          label="Time pattern"
          value={format.pattern}
          options={TIMES}
          disabled={locked}
          onChoose={(pattern) => set({ kind: 'time', pattern })}
        />
      ) : null}
      {format?.kind === 'special' || format?.kind === 'mask' ? (
        <PanelListField
          label="Special"
          value={format.kind === 'mask' ? 'mask' : format.special}
          options={SPECIALS}
          disabled={locked}
          onChoose={(special) =>
            set(special === 'mask' ? BUILT_FIELD_FORMAT_STARTS.mask : { kind: 'special', special })
          }
        />
      ) : null}
      {format?.kind === 'mask' ? (
        <PanelTextField
          key={`mask ${id} ${format.mask}`}
          label="Input mask"
          shown={format.mask}
          most={PDF_FIELD_NAME_MAX_CHARS}
          disabled={locked}
          problem={null}
          note={MASK_COPY}
          onTake={(mask) => {
            if (mask !== '' && mask !== format.mask) set({ kind: 'mask', mask });
          }}
        />
      ) : null}
    </>
  );
}
