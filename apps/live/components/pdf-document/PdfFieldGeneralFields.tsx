'use client';

// A built field's General tab (docs/specs/035-pdf-documents/building-fields.md "Properties"): its name, taken by Enter
// or by leaving it and put back by Escape, a name refused saying why and a name of another field of its type asking
// "Use the same field in both places?"; its type, within its family, asked first; Locked, which dims the rest; its
// tooltip, the field's accessible name, asked for while empty; then its visibility, read-only and required, each
// applied at once. A field of the file keeps its name and type, shown to read (building-fields.md "A field of the
// file").
import {
  BUILT_FIELD_VISIBILITIES,
  PDF_FIELD_NAME_MAX_CHARS,
  PDF_NAME_MAX_CHARS,
  type BuiltFieldVisibility,
} from '@livedoc/pdf-documents';
import { PanelListField } from '@/components/text-document/TextDocumentPanelFields';
import {
  CHANGE_TYPE_COPY,
  JOIN_COPY,
  JOIN_QUESTION,
  KEEP_APART_COPY,
  KEEP_TYPE_COPY,
  TYPE_KEPT_COPY,
  typeQuestion,
} from '@/lib/pdf-document/pdf-field-naming';
import { FIELD_TOOL_LABELS } from '@/lib/pdf-document/pdf-field-tools';
import type { PdfFieldProperties } from '@/lib/pdf-document/usePdfFieldProperties';
import { PanelCheck, PanelTextField, Question } from './PdfFieldPanelControls';

/** What the panel says while a field has no tooltip (building-fields.md "Keyboard and accessibility"). */
export const NO_TOOLTIP_COPY = 'Add a tooltip. Screen readers read it as the field’s name.';

/** What General says of a field of the file's name and type (building-fields.md "A field of the file"). */
export const FILE_FIELD_KEPT_COPY = 'A field of the file keeps its name and type.';

const VISIBILITY_NAMES: Readonly<Record<BuiltFieldVisibility, string>> = {
  visible: 'Visible',
  hidden: 'Hidden',
  'no-print': 'Visible but not printed',
  'print-only': 'Hidden but printed',
};
const VISIBILITIES = BUILT_FIELD_VISIBILITIES.map(
  (visibility) => [visibility, VISIBILITY_NAMES[visibility]] as const,
);

export function PdfFieldGeneralFields({
  properties,
  selected,
}: {
  properties: PdfFieldProperties;
  selected: NonNullable<PdfFieldProperties['field']>;
}) {
  const { setProperties } = properties;
  const locked = selected.general.locked;
  return (
    <>
      {/* A new name from anyone, Keep apart, or another field starts the field afresh. */}
      <PanelTextField
        key={`name ${selected.id} ${selected.field.name} ${properties.nameNonce}`}
        label="Name"
        shown={selected.field.name}
        most={PDF_FIELD_NAME_MAX_CHARS}
        start
        disabled={locked && !selected.ofFile}
        readOnly={selected.ofFile}
        problem={properties.refused}
        onTake={properties.setName}
      />
      {properties.asking !== null ? (
        <Question
          question={JOIN_QUESTION}
          yes={[JOIN_COPY, properties.join]}
          no={[KEEP_APART_COPY, properties.keepApart]}
        />
      ) : null}
      <div className="flex flex-col">
        <PanelListField
          label="Type"
          value={selected.field.type}
          options={selected.types.map((type) => [type, FIELD_TOOL_LABELS[type]] as const)}
          disabled={locked || selected.shownTwice || selected.types.length === 1}
          onChoose={properties.setType}
        />
        {selected.ofFile || selected.shownTwice ? (
          <p className="mt-1 text-supporting text-(--office-muted)">
            {selected.ofFile ? FILE_FIELD_KEPT_COPY : TYPE_KEPT_COPY}
          </p>
        ) : null}
      </div>
      {properties.askingType !== null ? (
        <Question
          question={typeQuestion(selected.field.name, properties.askingType)}
          yes={[CHANGE_TYPE_COPY, properties.changeType]}
          no={[KEEP_TYPE_COPY, properties.keepType]}
        />
      ) : null}
      <PanelCheck checked={locked} onCheck={(on) => setProperties({ locked: on })}>
        Locked
      </PanelCheck>
      <PanelTextField
        key={`tooltip ${selected.id} ${selected.general.tooltip}`}
        label="Tooltip"
        shown={selected.general.tooltip}
        most={PDF_NAME_MAX_CHARS}
        disabled={locked}
        problem={null}
        note={selected.general.tooltip === '' ? NO_TOOLTIP_COPY : null}
        onTake={(tooltip) => {
          if (tooltip !== selected.general.tooltip) setProperties({ tooltip });
        }}
      />
      <PanelListField
        label="Visibility"
        value={selected.general.visibility}
        options={VISIBILITIES}
        disabled={locked}
        onChoose={(visibility) => setProperties({ visibility })}
      />
      <div className="flex flex-col">
        <PanelCheck
          checked={selected.general.readOnly}
          disabled={locked}
          onCheck={(on) => setProperties({ readOnly: on })}
        >
          Read-only
        </PanelCheck>
        <PanelCheck
          checked={selected.general.required}
          disabled={locked}
          onCheck={(on) => setProperties({ required: on })}
        >
          Required
        </PanelCheck>
      </div>
    </>
  );
}
