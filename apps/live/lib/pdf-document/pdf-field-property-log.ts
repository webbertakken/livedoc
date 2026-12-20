// A built field's property changed (docs/specs/035-pdf-documents/building-fields.md "Telemetry and observability"):
// logged as `[pdf] built-field-changed tab=<tab> property=<property> page=<n>` and counted by its tab.
import type { BuiltFieldProperties } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';

/** A property as `[pdf] built-field-changed` names it, with its tab. */
export const PROPERTY_LOGS: Readonly<
  Record<
    | keyof BuiltFieldProperties
    | 'name'
    | 'type'
    | 'option'
    | 'options'
    | 'action'
    | 'format'
    | 'datePattern'
    | 'range'
    | 'calculation',
    readonly ['general' | 'look' | 'options' | 'format' | 'validate' | 'calculate', string]
  >
> = {
  name: ['general', 'name'],
  type: ['general', 'type'],
  locked: ['general', 'locked'],
  tooltip: ['general', 'tooltip'],
  visibility: ['general', 'visibility'],
  readOnly: ['general', 'read-only'],
  required: ['general', 'required'],
  border: ['look', 'border'],
  lineWidth: ['look', 'line-width'],
  borderStyle: ['look', 'border-style'],
  fill: ['look', 'fill'],
  font: ['look', 'font'],
  fontSize: ['look', 'font-size'],
  textColour: ['look', 'text-colour'],
  rotation: ['look', 'rotation'],
  alignment: ['options', 'alignment'],
  defaultValue: ['options', 'default-value'],
  multiLine: ['options', 'multi-line'],
  scrolls: ['options', 'scrolling'],
  limit: ['options', 'limit'],
  password: ['options', 'password'],
  comb: ['options', 'comb'],
  glyph: ['options', 'glyph'],
  ticked: ['options', 'ticked'],
  option: ['options', 'on-value'],
  options: ['options', 'choices'],
  sorted: ['options', 'sorted'],
  defaultOption: ['options', 'default-option'],
  typing: ['options', 'typing'],
  several: ['options', 'several'],
  label: ['options', 'label'],
  action: ['options', 'action'],
  format: ['format', 'format'],
  datePattern: ['format', 'date-pattern'],
  range: ['validate', 'range'],
  calculation: ['calculate', 'calculation'],
};

/** A property the Field panel changes. */
export type PdfFieldProperty = keyof typeof PROPERTY_LOGS;

/** Logs and counts `property` changed on the page at `at`. */
export function fieldPropertyChanged(property: PdfFieldProperty, at: number): void {
  const [tab, name] = PROPERTY_LOGS[property];
  debugLog(`[pdf] built-field-changed tab=${tab} property=${name} page=${at + 1}`);
  if (tab === 'look') track('Pdf', 'Changed', 'FieldProperty.Look');
  else if (tab === 'options') track('Pdf', 'Changed', 'FieldProperty.Options');
  else if (tab === 'format') track('Pdf', 'Changed', 'FieldProperty.Format');
  else if (tab === 'validate') track('Pdf', 'Changed', 'FieldProperty.Validate');
  else if (tab === 'calculate') track('Pdf', 'Changed', 'FieldProperty.Calculate');
  else track('Pdf', 'Changed', 'FieldProperty.General');
}
