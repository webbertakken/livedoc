'use client';

// A button's Options (docs/specs/035-pdf-documents/building-fields.md "Properties": Options): its label, the words
// of its action while none is given, taken by Enter or by leaving it; its action, Reset fields or Go to a page, and
// that page, page 1 when first chosen.
import { PDF_FIELD_NAME_MAX_CHARS, type BuiltField } from '@livedoc/pdf-documents';
import { PanelListField } from '@/components/text-document/TextDocumentPanelFields';
import type { PdfFieldProperties } from '@/lib/pdf-document/usePdfFieldProperties';
import { PanelTextField } from './PdfFieldPanelControls';

const ACTIONS = [
  ['reset', 'Reset fields'],
  ['page', 'Go to a page'],
] as const;

export function PdfFieldButtonOptions({
  properties,
  selected,
  button,
}: {
  properties: PdfFieldProperties;
  selected: NonNullable<PdfFieldProperties['field']>;
  button: Extract<BuiltField, { type: 'button' }>;
}) {
  const { options, id } = selected;
  const locked = selected.general.locked;
  const { action } = button;
  const pages = properties.pages;
  const goesTo = action === 'reset' ? -1 : pages.indexOf(action.page);
  return (
    <>
      <PanelTextField
        key={`label ${id} ${options.label}`}
        label="Label"
        shown={options.label}
        most={PDF_FIELD_NAME_MAX_CHARS}
        disabled={locked}
        problem={null}
        note={options.label === '' ? 'Empty, it shows what it does.' : null}
        onTake={(label) => {
          if (label !== options.label) properties.setProperties({ label });
        }}
      />
      <PanelListField
        label="Action"
        value={action === 'reset' ? 'reset' : 'page'}
        options={ACTIONS}
        disabled={locked || pages.length === 0}
        onChoose={(chosen) =>
          properties.setAction(chosen === 'reset' ? 'reset' : { page: pages[0]! })
        }
      />
      {action === 'reset' ? null : (
        <PanelListField
          label="Page"
          value={String(goesTo)}
          options={pages.map((_, at) => [String(at), `Page ${at + 1}`] as const)}
          disabled={locked}
          onChoose={(at) => properties.setAction({ page: pages[Number(at)]! })}
        />
      )}
    </>
  );
}
