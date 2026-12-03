// The Fields panel's rows (docs/specs/035-pdf-documents/fields.md "The Fields panel"): every shown field once, at its
// first place, in the tab order, with its type and its state; the required fields still to fill; how many fields
// carry a script LiveDoc does not run. Pure: the pages' fields and the values filled in, the time it is now.
import { FieldBehaviour, type FieldValue, type PageField } from '@livedoc/pdf-documents';
import { shownValue } from './pdf-field-fill';
import { isFillable } from './pdf-field-tabbing';

export type PdfFieldsPanelRow = {
  /** The field's full name. */
  readonly name: string;
  /** Its label, else its full name. */
  readonly label: string;
  readonly type: string;
  /** "Empty", "Filled", "Filled by Ada, 14:02", "Read-only"; empty for a field that holds no value. */
  readonly state: string;
  readonly required: boolean;
  /** Where it first shows: its page and its place in that page's tab order. */
  readonly page: number;
  readonly at: number;
  /** A person may fill it. */
  readonly fillable: boolean;
  /** A radio group: the keys go to its chosen button. */
  readonly group: boolean;
};

export type PdfFieldsPanel = {
  readonly rows: readonly PdfFieldsPanelRow[];
  /** The required fields a person may fill that are empty. */
  readonly stillToFill: readonly PdfFieldsPanelRow[];
  /** The fields whose script LiveDoc does not understand. */
  readonly scripted: number;
};

/** A field's type, as the panel says it. */
export function fieldTypeWord(field: PageField): string {
  switch (field.type) {
    case 'text':
      if (field.password) return 'Password';
      if (field.comb) return 'Comb';
      if (field.multiline) return 'Multi-line';
      return FieldBehaviour.plainDate(field.behaviour) ? 'Date' : 'Text';
    case 'tick-box':
      return 'Tick box';
    case 'radio':
      return 'Radio group';
    case 'dropdown':
      return 'Dropdown';
    case 'list':
      return 'List';
    case 'picture':
      return 'Picture';
    case 'button':
      return 'Button';
    case 'signature':
      return 'Signature';
  }
}

/** Whether a value shows as filled: words, a tick or a radio button on, an option chosen. */
const isFilled = (value: FieldValue['value']): boolean =>
  typeof value === 'string' ? value !== '' && value !== 'Off' : value.length > 0;

/** When a value was filled: its time today, else its day ("2 Dec"), in the person's own way of writing them. */
function whenFilled(at: number, now: Date, locale: string | undefined): string {
  const then = new Date(at);
  const today = then.toDateString() === now.toDateString();
  return new Intl.DateTimeFormat(
    locale,
    today ? { hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'short' },
  ).format(then);
}

function stateOf(
  field: PageField,
  filled: ReadonlyMap<string, FieldValue>,
  now: Date,
  locale: string | undefined,
): string {
  if (field.type === 'button' || field.type === 'signature' || field.password) return '';
  if (field.readOnly) return 'Read-only';
  const value = shownValue(filled, field);
  if (!isFilled(value)) return 'Empty';
  const held = filled.get(field.name);
  return held ? `Filled by ${held.by}, ${whenFilled(held.at, now, locale)}` : 'Filled';
}

export function fieldsPanel(
  pages: readonly (readonly PageField[])[],
  filled: ReadonlyMap<string, FieldValue>,
  now: Date,
  locale?: string,
): PdfFieldsPanel {
  const listed = new Set<string>();
  const rows: PdfFieldsPanelRow[] = [];
  let scripted = 0;
  pages.forEach((fields, page) =>
    fields.forEach((field, at) => {
      if (field.hidden || listed.has(field.name)) return;
      listed.add(field.name);
      if (field.behaviour.scripted > 0) scripted += 1;
      rows.push({
        name: field.name,
        label: field.label || field.name,
        type: fieldTypeWord(field),
        state: stateOf(field, filled, now, locale),
        required: field.required,
        page,
        at,
        fillable: isFillable(field),
        group: field.type === 'radio',
      });
    }),
  );
  const stillToFill = rows.filter((row) => row.required && row.fillable && row.state === 'Empty');
  return { rows, stillToFill, scripted };
}
