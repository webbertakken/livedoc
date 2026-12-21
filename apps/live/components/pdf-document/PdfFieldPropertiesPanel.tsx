'use client';

// A built field's properties (docs/specs/035-pdf-documents/building-fields.md "Properties"): the side panel Field on
// the right, following the selected field built here, its tabs General and Look, Options where its type has any,
// Format for a text or a date field, Validate for a text field formatted as a number, Calculate for a text field. A
// field of the file shows General, and Look and Options where they are not the file's drawing alone.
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

/**
 * Whether a field shows a tab (building-fields.md "Properties"): each as its type and format offer it; a field of the
 * file shows General, and Look and Options where it takes them, until its other tabs are built (building-fields.md "A
 * field of the file").
 */
function offers(tab: Tab, field: BuiltField, ofFile: boolean): boolean {
  if (ofFile)
    return (
      tab === 'general' || ((tab === 'look' || tab === 'options') && FILE_LOOKS.has(field.type))
    );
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
  const tabs = selected
    ? TABS.filter(([each]) => offers(each, selected.field, selected.ofFile))
    : TABS;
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
            {shown === 'general' ? (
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
