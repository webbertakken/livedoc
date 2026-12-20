'use client';

// A built field's properties (docs/specs/035-pdf-documents/building-fields.md "Properties"): the side panel Field on
// the right, following the selected field built here, its tabs General and Look, Options where its type has any, and
// Format for a text or a date field.
import { useId, useState } from 'react';
import { OfficeDialogTabs, officeTabPanel } from '@/components/office/OfficeDialogTabs';
import { OfficePanel } from '@/components/office/OfficePanel';
import {
  OFFICE_PANEL_WIDTH,
  clampPanelWidth,
  type OfficePanelSpec,
} from '@/lib/office/office-panels';
import { FIELD_PROPERTIES } from '@/lib/pdf-document/pdf-menus';
import { optionKeysOf } from '@livedoc/pdf-documents';
import { NO_FIELD_COPY, type PdfFieldProperties } from '@/lib/pdf-document/usePdfFieldProperties';
import { PdfFieldGeneralFields } from './PdfFieldGeneralFields';
import { PdfFieldLookFields } from './PdfFieldLookFields';
import { PdfFieldFormatFields } from './PdfFieldFormatFields';
import { PdfFieldOptionsFields } from './PdfFieldOptionsFields';

export const FIELD_PROPERTIES_PANEL: OfficePanelSpec = {
  id: 'field-properties',
  title: 'Field',
  side: 'right',
  item: FIELD_PROPERTIES,
};

type Tab = 'general' | 'look' | 'options' | 'format';
const TABS: readonly (readonly [Tab, string])[] = [
  ['general', 'General'],
  ['look', 'Look'],
  ['options', 'Options'],
  ['format', 'Format'],
];

export function PdfFieldPropertiesPanel({ properties }: { properties: PdfFieldProperties }) {
  const id = useId();
  const [width, setWidth] = useState<number>(OFFICE_PANEL_WIDTH.initial);
  const [tab, setTab] = useState<Tab>('general');
  const { field: selected } = properties;
  // A type with no Options shows no Options tab; one chosen before shows General.
  const type = selected?.field.type;
  const tabs = TABS.filter(
    ([each]) =>
      (each !== 'options' || (type !== undefined && optionKeysOf(type).length > 0)) &&
      (each !== 'format' || type === 'text' || type === 'date'),
  );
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
            ) : (
              <PdfFieldFormatFields properties={properties} selected={selected} />
            )}
          </div>
        </div>
      ) : (
        <p className="px-2 py-1 text-body text-(--office-muted)">{NO_FIELD_COPY}</p>
      )}
    </OfficePanel>
  );
}
