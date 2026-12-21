'use client';

// A built field's Options tab (docs/specs/035-pdf-documents/building-fields.md "Properties": Options): a text field's
// alignment, default value, multi-line, scrolling, character limit, password and comb; a date field's alignment and
// default value; a tick box's glyph, on value and ticked by default, a radio button's glyph, option and chosen by
// default. Each applies at once; the default value, the limit and the on value when Enter is pressed or the field is
// left.
// Comb is offered only with a limit and neither multi-line nor password, and ticking either takes it off; a password
// field holds no default value. A locked field's options are dimmed. A field of the file keeps its on value, shown as
// text, and a glyph the panel does not offer shows as one more choice (building-fields.md "A field of the file").
import { useState } from 'react';
import {
  BUILT_FIELD_ALIGNMENTS,
  BUILT_FIELD_GLYPHS,
  PDF_FIELD_NAME_MAX_CHARS,
  PDF_FIELD_VALUE_MAX_CHARS,
  optionKeysOf,
  type BuiltFieldAlignment,
  type BuiltFieldGlyph,
} from '@livedoc/pdf-documents';
import { PanelListField } from '@/components/text-document/TextDocumentPanelFields';
import type { PdfFieldProperties } from '@/lib/pdf-document/usePdfFieldProperties';
import { PdfFieldButtonOptions } from './PdfFieldButtonOptions';
import { PdfFieldChoiceOptions } from './PdfFieldChoiceOptions';
import { PanelCheck, PanelTextField } from './PdfFieldPanelControls';

const ALIGNMENT_NAMES: Readonly<Record<BuiltFieldAlignment, string>> = {
  left: 'Left',
  centre: 'Centre',
  right: 'Right',
};
const ALIGNMENTS = BUILT_FIELD_ALIGNMENTS.map(
  (alignment) => [alignment, ALIGNMENT_NAMES[alignment]] as const,
);

const GLYPH_NAMES: Readonly<Record<BuiltFieldGlyph, string>> = {
  tick: 'Tick',
  cross: 'Cross',
  circle: 'Circle',
  square: 'Square',
  diamond: 'Diamond',
  star: 'Star',
};
const GLYPHS = BUILT_FIELD_GLYPHS.map((glyph) => [glyph, GLYPH_NAMES[glyph]] as const);

/** The value of the one more choice that stands for the file's own glyph. */
const THE_FILES = 'file';

/** What a field of the file says of its on value. */
export const ON_VALUE_KEPT_COPY = 'A field of the file keeps its on value.';

/** A tick box's or a radio button's Options: its glyph, what it stands for when on, and whether it is by default. */
function PressedOptions({
  properties,
  selected,
}: {
  properties: PdfFieldProperties;
  selected: NonNullable<PdfFieldProperties['field']>;
}) {
  const { field, options, id, ofFile, theFiles } = selected;
  const locked = selected.general.locked;
  const radio = field.type === 'radio';
  return (
    <>
      <PanelListField
        label="Glyph"
        value={theFiles.glyph ? THE_FILES : options.glyph}
        options={
          theFiles.glyph ? [[THE_FILES, `${theFiles.glyph} (the file's)`], ...GLYPHS] : GLYPHS
        }
        disabled={locked}
        onChoose={(glyph) => {
          if (glyph !== THE_FILES) properties.setProperties({ glyph: glyph });
        }}
      />
      {'option' in field ? (
        <PanelTextField
          key={`on ${id} ${field.option}`}
          label={radio ? 'Option' : 'On value'}
          shown={field.option}
          most={PDF_FIELD_NAME_MAX_CHARS}
          disabled={locked}
          readOnly={ofFile}
          problem={properties.onValueRefused}
          {...(ofFile ? { note: ON_VALUE_KEPT_COPY } : {})}
          onTake={properties.setOnValue}
        />
      ) : null}
      <PanelCheck
        checked={options.ticked}
        disabled={locked}
        onCheck={(ticked) => properties.setProperties({ ticked })}
      >
        {radio ? 'Chosen by default' : 'Ticked by default'}
      </PanelCheck>
    </>
  );
}

/** Why a limit typed was refused. */
export const LIMIT_COPY = `Use a whole number from 1 to ${PDF_FIELD_VALUE_MAX_CHARS.toLocaleString('en-GB')}, or leave it empty.`;
/** What the comb is, said under it. */
export const COMB_COPY =
  'One character a box, to the limit. Needs a limit, one line and no password.';

/** A limit typed: 0 for none, null where it is no whole number in range. */
function limitOf(typed: string): number | null {
  const trimmed = typed.trim();
  if (trimmed === '') return 0;
  if (!/^\d{1,6}$/.test(trimmed)) return null;
  const limit = Number(trimmed);
  return limit >= 1 && limit <= PDF_FIELD_VALUE_MAX_CHARS ? limit : null;
}

export function PdfFieldOptionsFields({
  properties,
  selected,
}: {
  properties: PdfFieldProperties;
  selected: NonNullable<PdfFieldProperties['field']>;
}) {
  const { setProperties } = properties;
  const { options, id } = selected;
  const keys = optionKeysOf(selected.field.type);
  const locked = selected.general.locked;
  // A limit refused is the field's it was typed for.
  const [refused, setRefused] = useState<string | null>(null);
  const combOffered = options.limit > 0 && !options.multiLine && !options.password;
  if (keys.includes('glyph')) return <PressedOptions properties={properties} selected={selected} />;
  if (selected.field.type === 'button')
    return (
      <PdfFieldButtonOptions properties={properties} selected={selected} button={selected.field} />
    );
  if (keys.includes('sorted'))
    return <PdfFieldChoiceOptions properties={properties} selected={selected} />;
  return (
    <>
      <PanelListField
        label="Alignment"
        value={options.alignment}
        options={ALIGNMENTS}
        disabled={locked}
        onChoose={(alignment) => setProperties({ alignment })}
      />
      <PanelTextField
        key={`default ${id} ${options.defaultValue}`}
        label="Default value"
        shown={options.defaultValue}
        most={options.limit > 0 ? options.limit : PDF_FIELD_VALUE_MAX_CHARS}
        disabled={locked || options.password}
        problem={null}
        onTake={(defaultValue) => {
          if (defaultValue !== options.defaultValue) setProperties({ defaultValue });
        }}
      />
      {keys.includes('multiLine') ? (
        <>
          <div className="flex flex-col">
            <PanelCheck
              checked={options.multiLine}
              disabled={locked}
              onCheck={(multiLine) =>
                setProperties(multiLine ? { multiLine, comb: false } : { multiLine })
              }
            >
              Multi-line
            </PanelCheck>
            <PanelCheck
              checked={options.scrolls}
              disabled={locked}
              onCheck={(scrolls) => setProperties({ scrolls })}
            >
              Scroll long text
            </PanelCheck>
            <PanelCheck
              checked={options.password}
              disabled={locked}
              onCheck={(password) =>
                setProperties(password ? { password, comb: false, defaultValue: '' } : { password })
              }
            >
              Password
            </PanelCheck>
          </div>
          <PanelTextField
            key={`limit ${id} ${options.limit}`}
            label="Character limit"
            shown={options.limit > 0 ? String(options.limit) : ''}
            most={6}
            disabled={locked}
            problem={refused}
            onTake={(typed) => {
              const limit = limitOf(typed);
              if (limit === null) return setRefused(LIMIT_COPY);
              setRefused(null);
              if (limit !== options.limit)
                setProperties(limit === 0 ? { limit, comb: false } : { limit });
            }}
          />
          <PanelCheck
            checked={options.comb}
            disabled={locked || !combOffered}
            note={COMB_COPY}
            onCheck={(comb) => setProperties({ comb })}
          >
            Comb
          </PanelCheck>
        </>
      ) : null}
    </>
  );
}
