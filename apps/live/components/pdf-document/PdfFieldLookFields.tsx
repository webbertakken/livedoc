'use client';

// A built field's Look tab (docs/specs/035-pdf-documents/building-fields.md "Properties": Look): its border colour or
// None, line width and border style, its fill or None, its words' font, size and colour where it shows words, and
// its rotation, each applied at once; colours from the one colour picker. A locked field's look is dimmed.
import {
  BUILT_FIELD_BORDER_STYLES,
  BUILT_FIELD_FONTS,
  BUILT_FIELD_FONT_SIZES,
  BUILT_FIELD_LINE_WIDTHS,
  BUILT_FIELD_NO_COLOUR,
  BUILT_FIELD_ROTATIONS,
  type BuiltFieldBorderStyle,
  type BuiltFieldFontSize,
  type BuiltFieldLineWidth,
  type BuiltFieldRotation,
  type BuiltFieldType,
} from '@livedoc/pdf-documents';
import { OFFICE_PANEL_CONTROL } from '@/components/office/OfficePanel';
import { OfficeDialogColourField } from '@/components/office/OfficeDialogColourField';
import { PANEL_LABEL, PanelListField } from '@/components/text-document/TextDocumentPanelFields';
import type { PdfFieldProperties } from '@/lib/pdf-document/usePdfFieldProperties';

const WIDTH_NAMES: Readonly<Record<BuiltFieldLineWidth, string>> = {
  1: 'Thin',
  2: 'Medium',
  3: 'Thick',
};
const WIDTHS = BUILT_FIELD_LINE_WIDTHS.map((width) => [String(width), WIDTH_NAMES[width]] as const);
const STYLE_NAMES: Readonly<Record<BuiltFieldBorderStyle, string>> = {
  solid: 'Solid',
  dashed: 'Dashed',
  bevelled: 'Bevelled',
  inset: 'Inset',
  underline: 'Underline',
};
const STYLES = BUILT_FIELD_BORDER_STYLES.map((style) => [style, STYLE_NAMES[style]] as const);
/** A face's name as a person reads it: its standard name's parts spaced ("Times Bold Italic"). */
const FONTS = BUILT_FIELD_FONTS.map(
  (font) =>
    [
      font,
      font
        .replace('-', ' ')
        .replace('BoldOblique', 'Bold Oblique')
        .replace('BoldItalic', 'Bold Italic'),
    ] as const,
);
const SIZES = BUILT_FIELD_FONT_SIZES.map(
  (size) => [String(size), size === 0 ? 'Auto' : `${size} pt`] as const,
);
const ROTATIONS = BUILT_FIELD_ROTATIONS.map((turn) => [String(turn), `${turn}°`] as const);

/** The types whose words take a font size and a colour (building-fields.md "Properties": Look). */
const WORDED: ReadonlySet<BuiltFieldType> = new Set(['text', 'date', 'dropdown', 'list', 'button']);

function ColourField({
  label,
  name,
  value,
  none,
  disabled,
  onPick,
}: {
  label: string;
  // The picker button's own name.
  name: string;
  value: string;
  // The leading no-colour option's name; none offers no such option.
  none?: string;
  disabled: boolean;
  onPick: (value: string) => void;
}) {
  return (
    <div className="flex flex-col">
      <span className={PANEL_LABEL}>{label}</span>
      <OfficeDialogColourField
        label={name}
        value={value}
        {...(none ? { leading: none } : {})}
        className={OFFICE_PANEL_CONTROL}
        disabled={disabled}
        onPick={(picked) =>
          onPick(picked === BUILT_FIELD_NO_COLOUR ? picked : picked.toLowerCase())
        }
      />
    </div>
  );
}

export function PdfFieldLookFields({
  properties,
  selected,
}: {
  properties: PdfFieldProperties;
  selected: NonNullable<PdfFieldProperties['field']>;
}) {
  const { setProperties } = properties;
  const { look } = selected;
  const locked = selected.general.locked;
  return (
    <>
      <ColourField
        label="Border colour"
        name="Field border colour"
        value={look.border}
        none="None"
        disabled={locked}
        onPick={(border) => setProperties({ border })}
      />
      <PanelListField
        label="Line width"
        value={String(look.lineWidth)}
        options={WIDTHS}
        disabled={locked || look.border === BUILT_FIELD_NO_COLOUR}
        onChoose={(width) => setProperties({ lineWidth: Number(width) as BuiltFieldLineWidth })}
      />
      <PanelListField
        label="Border style"
        value={look.borderStyle}
        options={STYLES}
        disabled={locked || look.border === BUILT_FIELD_NO_COLOUR}
        onChoose={(borderStyle) => setProperties({ borderStyle })}
      />
      <ColourField
        label="Fill colour"
        name="Field fill colour"
        value={look.fill}
        none="None"
        disabled={locked}
        onPick={(fill) => setProperties({ fill })}
      />
      {WORDED.has(selected.field.type) ? (
        <>
          <PanelListField
            label="Font"
            value={look.font}
            options={FONTS}
            disabled={locked}
            onChoose={(font) => setProperties({ font })}
          />
          <PanelListField
            label="Font size"
            value={String(look.fontSize)}
            options={SIZES}
            disabled={locked}
            onChoose={(size) => setProperties({ fontSize: Number(size) as BuiltFieldFontSize })}
          />
          <ColourField
            label="Text colour"
            name="Field text colour"
            value={look.textColour}
            disabled={locked}
            onPick={(textColour) => setProperties({ textColour })}
          />
        </>
      ) : null}
      <PanelListField
        label="Rotation"
        value={String(look.rotation)}
        options={ROTATIONS}
        disabled={locked}
        onChoose={(turn) => setProperties({ rotation: Number(turn) as BuiltFieldRotation })}
      />
    </>
  );
}
