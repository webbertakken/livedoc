// Companion spreadsheets (docs/specs/029-sheets/templates.md "Where they show"): three Diagram templates come with a
// spreadsheet of the live numbers behind the drawing, made with it and linked after it. Here: what that spreadsheet is
// named and the sheet template it starts from; whoever makes the drawing makes and links it.
import { TEMPLATE_START_SHEETS, type SheetTemplateId, type TemplateStartId } from '@livedoc/sheets';

type Companion = {
  // The drawing's tab name, then the spreadsheet's (its sheet's).
  diagram: string;
  sheet: string;
  start: TemplateStartId;
};

// The templates that come with one, each named for its kind (and its sheet's template start).
type CompanionTemplateKind = 'threat-model' | 'metric-tree' | 'value-stream-map';

export const TEMPLATE_COMPANION_SHEETS: Readonly<Record<CompanionTemplateKind, Companion>> = {
  'threat-model': { diagram: 'Threat Model', sheet: 'Threat Register', start: 'threat-model' },
  'metric-tree': { diagram: 'Metric Tree', sheet: 'Driver Model', start: 'metric-tree' },
  'value-stream-map': { diagram: 'Value Stream', sheet: 'Flow Data', start: 'value-stream-map' },
};

/** A companion template's drawing's tab name ("Threat Model"); null for every other template. */
export function companionDiagramName(kind: unknown): string | null {
  return (
    (TEMPLATE_COMPANION_SHEETS as Partial<Record<string, Companion>>)[String(kind)]?.diagram ?? null
  );
}

/**
 * A companion template's sheet as a spreadsheet of its own (docs/specs/029-sheets/templates.md "Agents elsewhere"):
 * its name and the sheet template it starts from; null for every other template.
 */
export function companionSheetOf(
  kind: unknown,
): { name: string; template: SheetTemplateId } | null {
  const c = (TEMPLATE_COMPANION_SHEETS as Partial<Record<string, Companion>>)[String(kind)];
  return c
    ? {
        name: c.sheet,
        template: TEMPLATE_START_SHEETS[c.start as keyof typeof TEMPLATE_START_SHEETS],
      }
    : null;
}
