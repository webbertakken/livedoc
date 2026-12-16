'use client';

// The Spacing panel (docs/specs/035-pdf-documents/editing-text.md "The Spacing panel"): the side panel on the right in
// Editing, its fields the caret's box's line spacing, space before and after, character spacing and horizontal scale.
// A field's value is taken by Enter, by leaving it or by the field going, brought into its range, and put back by Escape; an emptied field
// takes its format away; a value that is no number is put back. Focus in the panel keeps the box open.
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import {
  OFFICE_PANEL_CONTROL,
  OFFICE_PANEL_START,
  OfficePanel,
} from '@/components/office/OfficePanel';
import {
  OFFICE_PANEL_WIDTH,
  clampPanelWidth,
  type OfficePanelSpec,
} from '@/lib/office/office-panels';
import { TEXT_SPACING } from '@/lib/pdf-document/pdf-menus';
import {
  LINE_SPACING_MEASURED,
  SPACING_FIELDS,
  spacingRange,
  spacingText,
  spacingTyped,
  type SpacingField,
  type SpacingFieldSpec,
} from '@/lib/pdf-document/pdf-text-spacing';
import type { PdfTextSpacing } from '@/lib/pdf-document/usePdfTextSpacing';

export const TEXT_SPACING_PANEL: OfficePanelSpec = {
  id: 'text-spacing',
  title: 'Spacing',
  side: 'right',
  item: TEXT_SPACING,
};

/** The copy with no caret in a text box. */
export const NO_BOX_COPY = 'Place the caret in a text box to set its spacing.';

/** What the characters' fields change, under their heading. */
export const CHARACTERS_COPY = 'The selected text, or the whole box with none selected.';

/** One field: what is typed kept until Enter or leaving it; Escape puts it back. */
function SpacingInput({
  spec,
  shown,
  first,
  onValue,
}: {
  spec: SpacingFieldSpec;
  shown: number | null;
  first: boolean;
  onValue: (field: SpacingField, value: number | null) => void;
}) {
  const id = useId();
  const was = spacingText(shown);
  const [typed, setTyped] = useState(was);
  // A new value from anyone, or another box, starts the field afresh; the field itself stays, focus with it.
  const [seen, setSeen] = useState(was);
  if (seen !== was) {
    setSeen(was);
    setTyped(was);
  }
  const take = () => {
    // Passing through a field, a mixed one too, changes nothing.
    if (typed === was) return;
    const value = spacingTyped(spec, typed);
    if (value === undefined || spacingText(value) === was) return setTyped(was);
    setTyped(spacingText(value));
    onValue(spec.field, value === spec.own ? null : value);
  };
  // A value typed and not yet taken when the field goes (a press on the page left the box): taken for the box it
  // was typed for.
  const latest = useRef(take);
  useLayoutEffect(() => {
    latest.current = take;
  });
  useEffect(() => () => latest.current(), []);
  return (
    <div className="grid grid-cols-[8rem_5rem_1fr] items-center gap-2 px-2 py-1">
      <label htmlFor={id} className="text-supporting text-(--office-muted)">
        {spec.label}
      </label>
      <input
        id={id}
        {...(first ? { [OFFICE_PANEL_START]: '' } : {})}
        data-pdf-spacing={spec.field}
        className={`${OFFICE_PANEL_CONTROL} w-20`}
        inputMode="decimal"
        aria-describedby={`${id}-unit`}
        placeholder={spec.field === 'lineSpacing' ? LINE_SPACING_MEASURED : undefined}
        value={typed}
        onChange={(event) => setTyped(event.target.value)}
        onBlur={take}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            take();
          } else if (event.key === 'Escape' && typed !== was) {
            event.preventDefault();
            event.stopPropagation();
            setTyped(was);
          }
        }}
      />
      <span className="text-body text-(--office-muted)">
        <span aria-hidden="true">{spec.unit}</span>
        <span id={`${id}-unit`} className="sr-only">
          {spacingRange(spec)}
        </span>
      </span>
    </div>
  );
}

function Group({
  legend,
  note,
  fields,
  spacing,
  first,
}: {
  legend: string;
  note?: string;
  fields: readonly SpacingFieldSpec[];
  spacing: PdfTextSpacing;
  first: boolean;
}) {
  const shown = spacing.shown!;
  return (
    <fieldset className="mt-2 flex flex-col">
      <legend className="px-2 pb-1 text-body font-medium text-(--office-ink)">{legend}</legend>
      {note ? <p className="px-2 pb-1 text-supporting text-(--office-muted)">{note}</p> : null}
      {fields.map((spec, at) => (
        <SpacingInput
          key={spec.field}
          spec={spec}
          shown={shown[spec.field]}
          first={first && at === 0}
          onValue={spacing.set}
        />
      ))}
    </fieldset>
  );
}

export function PdfTextSpacingPanel({ spacing }: { spacing: PdfTextSpacing }) {
  const [width, setWidth] = useState<number>(OFFICE_PANEL_WIDTH.initial);
  return (
    <OfficePanel
      spec={TEXT_SPACING_PANEL}
      width={width}
      onWidth={(next) => setWidth(clampPanelWidth(next))}
      onClose={spacing.close}
      focusNonce={spacing.focusNonce}
      holdsCaret
    >
      {spacing.shown ? (
        <div data-pdf-text-spacing="">
          <Group
            legend="Paragraphs"
            fields={SPACING_FIELDS.filter((spec) => spec.of === 'box')}
            spacing={spacing}
            first
          />
          <Group
            legend="Characters"
            note={CHARACTERS_COPY}
            fields={SPACING_FIELDS.filter((spec) => spec.of === 'characters')}
            spacing={spacing}
            first={false}
          />
        </div>
      ) : (
        <p className="px-2 py-1 text-body text-(--office-muted)">{NO_BOX_COPY}</p>
      )}
    </OfficePanel>
  );
}
