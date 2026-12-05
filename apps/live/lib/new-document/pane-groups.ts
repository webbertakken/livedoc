// What the New Document menu's pane lists for a blank (docs/specs/013-workspace/new-document-menu.md "The menu"): every
// template of the blank, in groups, blanks left out (a row of the list is the blank). A whole mode lists its start's
// groups, Recommended first, each template once, under the first group that holds it, leaving out the templates another
// blank lists from one of its groups (a template has one blank: Diagram leaves the mind maps to Brainstorm); a start's
// group lists that group;
// a Plan family lists its templates in the catalogue's order, the spreadsheet templates under their sheet templates'
// groups (docs/specs/029-sheets/templates.md, D521). Drawn from the starts and the catalogue, so a new template
// joins its blank's pane with no change here. Pure.
import {
  FORM_TEMPLATE_KINDS,
  NEW_DOCUMENT_BLANKS,
  PLAN_TEMPLATE_KINDS,
  isBlankTemplate,
  isSpreadsheetTemplateKind,
  type NewDocumentBlank,
  type PlanTemplateKind,
  type TemplateKind,
} from '@livedoc/templates';
import {
  SHEET_TEMPLATE_GROUPS,
  SHEET_TEMPLATES,
  TEMPLATE_START_SHEETS,
  isTemplateStart,
} from '@livedoc/sheets';
import { TEMPLATE_STARTS } from '@/components/start/start-template-items';

export type PaneGroup = { id: string; name: string; kinds: readonly TemplateKind[] };

const PLAN_FAMILY_NAMES = {
  boards: 'Board Templates',
  forms: 'Form Templates',
};

function planFamily(family: 'boards' | 'forms'): TemplateKind[] {
  if (family === 'forms') return [...FORM_TEMPLATE_KINDS];
  return PLAN_TEMPLATE_KINDS.filter((k) => !isSpreadsheetTemplateKind(k));
}

// The sheet template a spreadsheet template is made from; none for Blank Spreadsheet.
function sheetTemplateOf(kind: PlanTemplateKind) {
  if (!isTemplateStart(kind) || !(kind in TEMPLATE_START_SHEETS)) return undefined;
  const id = TEMPLATE_START_SHEETS[kind as keyof typeof TEMPLATE_START_SHEETS];
  return SHEET_TEMPLATES.find((t) => t.id === id);
}

// The spreadsheet templates under their sheet templates' groups, each group in the sheet templates' order.
export function spreadsheetGroups(): PaneGroup[] {
  const made = PLAN_TEMPLATE_KINDS.filter(isSpreadsheetTemplateKind).flatMap((kind) => {
    const sheet = sheetTemplateOf(kind);
    return sheet ? [{ kind, sheet }] : [];
  });
  const order = (id: string) => SHEET_TEMPLATES.findIndex((t) => t.id === id);
  return SHEET_TEMPLATE_GROUPS.map((group) => ({
    id: group,
    name: group,
    kinds: made
      .filter((m) => m.sheet.group === group)
      .sort((a, b) => order(a.sheet.id) - order(b.sheet.id))
      .map((m) => m.kind),
  })).filter((g) => g.kinds.length > 0);
}

// The groups of a start another blank lists on its own (Brainstorm's mind maps), so a whole mode's
// pane leaves their templates to that blank.
function groupsClaimedFrom(start: string, by: NewDocumentBlank): Set<string> {
  return new Set(
    NEW_DOCUMENT_BLANKS.flatMap((b) => {
      const s = b.templates;
      return b !== by && s && 'start' in s && s.start === start && s.group ? [s.group] : [];
    }),
  );
}

export function paneGroupsFor(blank: NewDocumentBlank): PaneGroup[] {
  const source = blank.templates;
  // A document kind lists no templates until its gallery has them (new-document-menu.md "The blanks").
  if (!source) return [];
  const listed = (kinds: readonly TemplateKind[], seen: Set<TemplateKind>) =>
    kinds.filter((k) => !isBlankTemplate(k) && !seen.has(k) && (seen.add(k), true));
  if ('plan' in source) {
    if (source.plan === 'spreadsheets') return spreadsheetGroups();
    const kinds = listed(planFamily(source.plan), new Set());
    return [{ id: source.plan, name: PLAN_FAMILY_NAMES[source.plan], kinds }];
  }
  const groups = TEMPLATE_STARTS[source.start].groups;
  const chosen = source.group ? groups.filter((g) => g.id === source.group) : groups;
  // Pre-seen, so a claimed template is left out of every group, Recommended included.
  const claimed = groupsClaimedFrom(source.start, blank);
  const seen = new Set<TemplateKind>(
    source.group ? [] : groups.filter((g) => claimed.has(g.id)).flatMap((g) => g.kinds),
  );
  return chosen
    .map((g) => ({ id: g.id, name: g.name, kinds: listed(g.kinds, seen) }))
    .filter((g) => g.kinds.length > 0);
}
