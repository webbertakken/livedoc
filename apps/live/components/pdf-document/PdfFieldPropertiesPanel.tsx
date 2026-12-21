'use client';

// A built field's properties (docs/specs/035-pdf-documents/building-fields.md "Properties"): the side panel Field on
// the right, following the selected field built here, its tabs General and Look, Options where its type has any,
// Format for a text or a date field, Validate for a text field formatted as a number, Calculate for a text field. A
// field of the file shows General, Look and Options where they are not the file's drawing alone, its Format, Validate
// and Calculate as a field built here's, and a tab of its custom script, read-only, with Remove script.
import { useId, useState } from 'react';
import { OfficeDialogTabs, officeTabPanel } from '@/components/office/OfficeDialogTabs';
import { OfficePanel } from '@/components/office/OfficePanel';
import {
  OFFICE_PANEL_WIDTH,
  clampPanelWidth,
  type OfficePanelSpec,
} from '@/lib/office/office-panels';
import { FIELD_PROPERTIES } from '@/lib/pdf-document/pdf-menus';
import { optionKeysOf, type BuiltField } from '@livedoc/pdf-documents';
import { NO_FIELD_COPY, type PdfFieldProperties } from '@/lib/pdf-document/usePdfFieldProperties';
import { PdfFieldGeneralFields } from './PdfFieldGeneralFields';
import { PdfFieldLookFields } from './PdfFieldLookFields';
import { PdfFieldCalculateFields, PdfFieldValidateFields } from './PdfFieldCalculateFields';
import { PdfFieldFormatFields } from './PdfFieldFormatFields';
import { PdfFieldOptionsFields } from './PdfFieldOptionsFields';
import { PdfFieldCustomScript } from './PdfFieldCustomScript';

export const FIELD_PROPERTIES_PANEL: OfficePanelSpec = {
  id: 'field-properties',
  title: 'Field',
  side: 'right',
  item: FIELD_PROPERTIES,
};

type Tab = 'general' | 'look' | 'options' | 'format' | 'validate' | 'calculate';
const TABS: readonly (readonly [Tab, string])[] = [
  ['general', 'General'],
  ['look', 'Look'],
  ['options', 'Options'],
  ['format', 'Format'],
  ['validate', 'Validate'],
  ['calculate', 'Calculate'],
];

/**
 * The types of a field of the file whose look and Options it takes: a button, a picture and a signature field keep the
 * file's.
 */
const FILE_LOOKS: ReadonlySet<BuiltField['type']> = new Set([
  'text',
  'date',
  'dropdown',
  'list',
  'tick-box',
  'radio',
]);

/** The Format categories that a field of the file's format kept as the file's is one of, which Validate shows for. */
const NUMBERS_KEPT: ReadonlySet<string | undefined> = new Set(['Number', 'Percentage']);

/**
 * Whether a field shows a tab (building-fields.md "Properties"): each as its type and format offer it. A field of the
 * file (building-fields.md "A field of the file") shows Look and Options where it takes them; Validate also where it
 * holds a range or a number format kept as the file's; and any tab where it holds a custom script of that tab.
 */
function offers(tab: Tab, selected: NonNullable<PdfFieldProperties['field']>): boolean {
  const { field, ofFile, custom, theFiles } = selected;
  if (ofFile) {
    if (tab === 'look' || tab === 'options') return FILE_LOOKS.has(field.type);
    if (tab !== 'general' && custom[tab]) return true;
    if (tab === 'validate')
      return (
        (field.type === 'text' &&
          (field.range !== undefined || NUMBERS_KEPT.has(theFiles.format))) ||
        offersBuilt(tab, field)
      );
  }
  return offersBuilt(tab, field);
}

/** Whether a field built here shows a tab (building-fields.md "Properties"). */
function offersBuilt(tab: Tab, field: BuiltField): boolean {
  switch (tab) {
    case 'options':
      return optionKeysOf(field.type).length > 0;
    case 'format':
      return field.type === 'text' || field.type === 'date';
    case 'validate':
      return (
        field.type === 'text' &&
        (field.format?.kind === 'number' || field.format?.kind === 'percent')
      );
    case 'calculate':
      return field.type === 'text';
    default:
      return true;
  }
}

export function PdfFieldPropertiesPanel({ properties }: { properties: PdfFieldProperties }) {
  const id = useId();
  const [width, setWidth] = useState<number>(OFFICE_PANEL_WIDTH.initial);
  const [tab, setTab] = useState<Tab>('general');
  const { field: selected } = properties;
  // A type with no Options shows no Options tab; one chosen before shows General.
  const tabs = selected ? TABS.filter(([each]) => offers(each, selected)) : TABS;
  const shown = tabs.some(([each]) => each === tab) ? tab : 'general';
  return (
    <OfficePanel
      spec={FIELD_PROPERTIES_PANEL}
      width={width}
      onWidth={(next) => setWidth(clampPanelWidth(next))}
      onClose={properties.close}
      focusNonce={properties.focusNonce}
    >
      {selected ? (
        <div data-pdf-field-properties={selected.id} className="flex flex-col px-2 pt-1">
          <OfficeDialogTabs
            id={id}
            label="Field properties"
            tabs={tabs}
            value={shown}
            onChange={setTab}
          />
          <div {...officeTabPanel(id, shown)} className="flex flex-col gap-4">
            {shown !== 'general' &&
            shown !== 'look' &&
            shown !== 'options' &&
            selected.custom[shown] ? (
              <PdfFieldCustomScript
                scripts={selected.custom[shown]}
                disabled={selected.general.locked}
                onRemove={() => properties.removeScript(shown)}
              />
            ) : shown === 'general' ? (
              <PdfFieldGeneralFields properties={properties} selected={selected} />
            ) : shown === 'look' ? (
              <PdfFieldLookFields properties={properties} selected={selected} />
            ) : shown === 'options' ? (
              <PdfFieldOptionsFields
                key={selected.id}
                properties={properties}
                selected={selected}
              />
            ) : shown === 'format' ? (
              <PdfFieldFormatFields properties={properties} selected={selected} />
            ) : selected.field.type !== 'text' ? null : shown === 'validate' ? (
              <PdfFieldValidateFields
                key={selected.id}
                properties={properties}
                selected={selected}
                text={selected.field}
              />
            ) : (
              <PdfFieldCalculateFields
                key={selected.id}
                properties={properties}
                selected={selected}
                text={selected.field}
              />
            )}
          </div>
        </div>
      ) : (
        <p className="px-2 py-1 text-body text-(--office-muted)">{NO_FIELD_COPY}</p>
      )}
    </OfficePanel>
  );
}
