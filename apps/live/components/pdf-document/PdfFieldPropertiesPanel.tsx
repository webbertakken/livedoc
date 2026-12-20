'use client';

// A built field's properties (docs/specs/035-pdf-documents/building-fields.md "Properties"): the side panel Field on
// the right, following the selected field built here. General reads its name, taken by Enter or by leaving it and put
// back by Escape, a name refused saying why and a name of another field of its type asking "Use the same field in
// both places?"; its type, within its family, asked first; Locked, which dims the rest; its tooltip as the name; then
// its visibility, read-only and required, each applied at once.
import { useId, useState } from 'react';
import {
  BUILT_FIELD_VISIBILITIES,
  PDF_FIELD_NAME_MAX_CHARS,
  PDF_NAME_MAX_CHARS,
  type BuiltFieldVisibility,
} from '@livedoc/pdf-documents';
import {
  OFFICE_PANEL_CONTROL,
  OFFICE_PANEL_START,
  OfficePanel,
} from '@/components/office/OfficePanel';
import {
  PANEL_CHECK,
  PANEL_CHECK_ROW,
  PANEL_LABEL,
  PanelListField,
} from '@/components/text-document/TextDocumentPanelFields';
import {
  OFFICE_PANEL_WIDTH,
  clampPanelWidth,
  type OfficePanelSpec,
} from '@/lib/office/office-panels';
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
import { FIELD_PROPERTIES } from '@/lib/pdf-document/pdf-menus';
import { NO_FIELD_COPY, type PdfFieldProperties } from '@/lib/pdf-document/usePdfFieldProperties';

export const FIELD_PROPERTIES_PANEL: OfficePanelSpec = {
  id: 'field-properties',
  title: 'Field',
  side: 'right',
  item: FIELD_PROPERTIES,
};

/** What the panel says while a field has no tooltip (building-fields.md "Keyboard and accessibility"). */
export const NO_TOOLTIP_COPY = 'Add a tooltip. Screen readers read it as the field’s name.';

const VISIBILITY_NAMES: Readonly<Record<BuiltFieldVisibility, string>> = {
  visible: 'Visible',
  hidden: 'Hidden',
  'no-print': 'Visible but not printed',
  'print-only': 'Hidden but printed',
};
const VISIBILITIES = BUILT_FIELD_VISIBILITIES.map(
  (visibility) => [visibility, VISIBILITY_NAMES[visibility]] as const,
);

const BUTTON =
  'touch-target relative h-row rounded-full border border-(--office-line) px-3 text-body text-(--office-primary) outline-none hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus)';

/** A question the panel asks of a change, with its two answers. */
function Question({
  question,
  yes,
  no,
}: {
  question: string;
  yes: readonly [string, () => void];
  no: readonly [string, () => void];
}) {
  return (
    <div
      role="group"
      aria-label={question}
      className="flex flex-col gap-2 rounded-control border border-(--office-line) p-2"
    >
      <p className="text-body text-(--office-ink)">{question}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={BUTTON} onClick={yes[1]}>
          {yes[0]}
        </button>
        <button type="button" className={BUTTON} onClick={no[1]}>
          {no[0]}
        </button>
      </div>
    </div>
  );
}

/** A text taken by Enter or by leaving its field; Escape puts back what it shows. */
function PanelTextField({
  label,
  shown,
  most,
  start = false,
  disabled = false,
  problem,
  note,
  onTake,
}: {
  label: string;
  shown: string;
  most: number;
  start?: boolean;
  disabled?: boolean;
  // Why what was typed was refused, said under it; null where it was not.
  problem: string | null;
  // What is said under it while there is no problem.
  note?: string | null;
  onTake: (typed: string) => void;
}) {
  const id = useId();
  const [typed, setTyped] = useState(shown);
  const said = problem ?? note ?? null;
  return (
    <div className="flex flex-col">
      <label htmlFor={id} className={PANEL_LABEL}>
        {label}
      </label>
      <input
        id={id}
        {...(start ? { [OFFICE_PANEL_START]: '' } : {})}
        className={`${OFFICE_PANEL_CONTROL} w-full`}
        value={typed}
        maxLength={most}
        disabled={disabled}
        aria-invalid={problem !== null}
        aria-describedby={said ? `${id}-said` : undefined}
        onChange={(event) => setTyped(event.target.value)}
        onBlur={() => onTake(typed)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            onTake(typed);
          } else if (event.key === 'Escape' && typed !== shown) {
            event.preventDefault();
            event.stopPropagation();
            setTyped(shown);
          }
        }}
      />
      {said ? (
        <p
          id={`${id}-said`}
          {...(problem ? { role: 'alert' } : {})}
          className={`mt-1 text-supporting ${problem ? 'text-(--office-error)' : 'text-(--office-muted)'}`}
        >
          {said}
        </p>
      ) : null}
    </div>
  );
}

export function PdfFieldPropertiesPanel({ properties }: { properties: PdfFieldProperties }) {
  const [width, setWidth] = useState<number>(OFFICE_PANEL_WIDTH.initial);
  const { field: selected, setGeneral } = properties;
  const locked = selected?.general.locked ?? false;
  return (
    <OfficePanel
      spec={FIELD_PROPERTIES_PANEL}
      width={width}
      onWidth={(next) => setWidth(clampPanelWidth(next))}
      onClose={properties.close}
      focusNonce={properties.focusNonce}
    >
      {selected ? (
        <div data-pdf-field-properties={selected.id} className="flex flex-col gap-4 px-2 pt-1">
          <h3 className="text-panel-title text-(--office-ink)">General</h3>

          {/* A new name from anyone, Keep apart, or another field starts the field afresh. */}
          <PanelTextField
            key={`name ${selected.id} ${selected.field.name} ${properties.nameNonce}`}
            label="Name"
            shown={selected.field.name}
            most={PDF_FIELD_NAME_MAX_CHARS}
            start
            disabled={locked}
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
            {selected.shownTwice ? (
              <p className="mt-1 text-supporting text-(--office-muted)">{TYPE_KEPT_COPY}</p>
            ) : null}
          </div>
          {properties.askingType !== null ? (
            <Question
              question={typeQuestion(selected.field.name, properties.askingType)}
              yes={[CHANGE_TYPE_COPY, properties.changeType]}
              no={[KEEP_TYPE_COPY, properties.keepType]}
            />
          ) : null}
          <label className={PANEL_CHECK_ROW}>
            <input
              type="checkbox"
              className={PANEL_CHECK}
              checked={locked}
              onChange={(event) => setGeneral({ locked: event.target.checked })}
            />
            Locked
          </label>
          <PanelTextField
            key={`tooltip ${selected.id} ${selected.general.tooltip}`}
            label="Tooltip"
            shown={selected.general.tooltip}
            most={PDF_NAME_MAX_CHARS}
            disabled={locked}
            problem={null}
            note={selected.general.tooltip === '' ? NO_TOOLTIP_COPY : null}
            onTake={(tooltip) => {
              if (tooltip !== selected.general.tooltip) setGeneral({ tooltip });
            }}
          />
          <PanelListField
            label="Visibility"
            value={selected.general.visibility}
            options={VISIBILITIES}
            disabled={locked}
            onChoose={(visibility) => setGeneral({ visibility })}
          />
          <div className="flex flex-col">
            <label className={PANEL_CHECK_ROW}>
              <input
                type="checkbox"
                className={PANEL_CHECK}
                checked={selected.general.readOnly}
                disabled={locked}
                onChange={(event) => setGeneral({ readOnly: event.target.checked })}
              />
              Read-only
            </label>
            <label className={PANEL_CHECK_ROW}>
              <input
                type="checkbox"
                className={PANEL_CHECK}
                checked={selected.general.required}
                disabled={locked}
                onChange={(event) => setGeneral({ required: event.target.checked })}
              />
              Required
            </label>
          </div>
        </div>
      ) : (
        <p className="px-2 py-1 text-body text-(--office-muted)">{NO_FIELD_COPY}</p>
      )}
    </OfficePanel>
  );
}
