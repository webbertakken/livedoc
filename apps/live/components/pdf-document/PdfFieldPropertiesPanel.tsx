'use client';

// A built field's properties (docs/specs/035-pdf-documents/building-fields.md "Properties"): the side panel Field on
// the right, following the selected field built here. General reads its type, then its name and tooltip, each taken
// by Enter or by leaving it and put back by Escape; a name refused says why, and a name of another field of its type
// asks "Use the same field in both places?"; then its visibility, read-only and required, each applied at once.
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
import { JOIN_COPY, JOIN_QUESTION, KEEP_APART_COPY } from '@/lib/pdf-document/pdf-field-naming';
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

/** A text taken by Enter or by leaving its field; Escape puts back what it shows. */
function PanelTextField({
  label,
  shown,
  most,
  start = false,
  problem,
  note,
  onTake,
}: {
  label: string;
  shown: string;
  most: number;
  start?: boolean;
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
          <dl className="flex flex-col">
            <dt className={PANEL_LABEL}>Type</dt>
            <dd className="text-body text-(--office-muted)">
              {FIELD_TOOL_LABELS[selected.field.type]}
            </dd>
          </dl>
          {/* A new name from anyone, Keep apart, or another field starts the field afresh. */}
          <PanelTextField
            key={`name ${selected.id} ${selected.field.name} ${properties.nameNonce}`}
            label="Name"
            shown={selected.field.name}
            most={PDF_FIELD_NAME_MAX_CHARS}
            start
            problem={properties.refused}
            onTake={properties.setName}
          />
          {properties.asking !== null ? (
            <div
              role="group"
              aria-label={JOIN_QUESTION}
              className="flex flex-col gap-2 rounded-control border border-(--office-line) p-2"
            >
              <p className="text-body text-(--office-ink)">{JOIN_QUESTION}</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={BUTTON} onClick={properties.join}>
                  {JOIN_COPY}
                </button>
                <button type="button" className={BUTTON} onClick={properties.keepApart}>
                  {KEEP_APART_COPY}
                </button>
              </div>
            </div>
          ) : null}
          <PanelTextField
            key={`tooltip ${selected.id} ${selected.general.tooltip}`}
            label="Tooltip"
            shown={selected.general.tooltip}
            most={PDF_NAME_MAX_CHARS}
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
            onChoose={(visibility) => setGeneral({ visibility })}
          />
          <div className="flex flex-col">
            <label className={PANEL_CHECK_ROW}>
              <input
                type="checkbox"
                className={PANEL_CHECK}
                checked={selected.general.readOnly}
                onChange={(event) => setGeneral({ readOnly: event.target.checked })}
              />
              Read-only
            </label>
            <label className={PANEL_CHECK_ROW}>
              <input
                type="checkbox"
                className={PANEL_CHECK}
                checked={selected.general.required}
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
