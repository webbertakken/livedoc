// A created document's seeded tabs may give `graph`, `mermaid` or `template` in place of `elements`
// (docs/specs/015-api/api.md, POST /api/documents): compiled here by the edit-operations engine's `applyReplace`,
// as a `replace` changeset compiles, so the CLI and the MCP create documents the way they replace tabs. A tab the
// engine refuses refuses the whole create, by its id, before anything is written.

import {
  creationIntentOf,
  type CreationIntent,
  type SheetCreateRequest,
} from '@livedoc/api-schema';
import { WorkbookRecord } from '@livedoc/sheets';
import { spreadsheetTemplateSheet } from '@livedoc/templates/spreadsheet-template-seed';
import { isDefaultTabName, type Tab } from '@livedoc/document';
import { applyReplace, type ReplaceBody } from '@livedoc/edit-operations';
import {
  buildTemplateTabs,
  companionSheetOf,
  isSpreadsheetTemplateKind,
  sheetTemplateOfKind,
  isTemplateKind,
  templateFamilyOf,
  templateTabName,
} from '@livedoc/templates';
import { engineLog } from '../changesets/log';
import { sheetTemplateName, type SpreadsheetAsk } from '../linked-spreadsheets/spreadsheet-maker';
import { engineRefusal } from '../changesets/request';
import { isPdfTab, isRecord } from '@livedoc/document';

const SOURCES = ['graph', 'mermaid', 'template'] as const;

type Refusal = { status: number; body: Record<string, unknown> };

// `templateElements`: the elements of every tab a template made, whose Plan boards bring their card types
// (docs/specs/026-plan/plan-templates.md "Card types a template uses").
// `spreadsheet`: a create of one spreadsheet template is a spreadsheet, its sheet and workbook made here.
// `spreadsheets`: the spreadsheets the route makes and links (docs/specs/029-sheets/templates.md "Agents elsewhere"):
// one for a spreadsheet template among other tabs, its tab left empty, and one for a companion template's sheet, on
// its drawing's tab.
type CompiledSeed =
  | {
      tabs: unknown[];
      intent: CreationIntent | null;
      templateElements: Tab['elements'];
      spreadsheet?: { sheets: SheetCreateRequest[]; workbook: WorkbookRecord };
      spreadsheets: SpreadsheetAsk[];
    }
  | { refusal: Refusal };

// The locale and time zone of a spreadsheet the api makes from a template: the templates are written in en-GB.
const TEMPLATE_WORKBOOK = { locale: 'en-GB', timeZone: 'UTC' } as const;

// A create whose one tab names a spreadsheet template and nothing else (docs/specs/029-sheets/templates.md "What one
// makes"): one sheet tab named as its sheet, the sheet filled from the template, and the workbook. Null otherwise; a
// template among other tabs is made as before.
function spreadsheetSeed(tabs: readonly unknown[], documentId: string): CompiledSeed | null {
  const raw = tabs.length === 1 ? tabs[0] : null;
  if (!isRecord(raw) || typeof raw.id !== 'string' || !sourceOf(raw)) return null;
  const template = raw.template;
  if (!isSpreadsheetTemplateKind(template)) return null;
  const sheet = spreadsheetTemplateSheet(template, raw.id, Date.now());
  if (!sheet) {
    console.warn('[documents] spreadsheet template unreadable', { documentId, template });
    return null;
  }
  const tab: Tab = { id: raw.id, name: sheet.title, kind: 'sheet', elements: [] };
  console.info('[documents] spreadsheet template made', { documentId, template });
  return {
    tabs: [tab],
    intent: creationIntentOf(tab),
    templateElements: [],
    spreadsheet: { sheets: [sheet], workbook: WorkbookRecord.create(TEMPLATE_WORKBOOK) },
    spreadsheets: [],
  };
}

// The source a seeded tab names, when it names exactly one and no elements.
function sourceOf(tab: Record<string, unknown>): ReplaceBody | null {
  const given = SOURCES.filter((key) => tab[key] !== undefined);
  if (given.length !== 1 || tab.elements !== undefined) return null;
  const key = given[0]!;
  return { [key]: tab[key] } as ReplaceBody;
}

// The first tab's name, by the templates' own rule (templateTabName); any other tab takes the name given.
export function seededTabName(given: string, template: unknown): string {
  return typeof template === 'string' && isTemplateKind(template)
    ? templateTabName(given, template)
    : given;
}

export function compileSeededTabs(tabs: readonly unknown[], documentId: string): CompiledSeed {
  const spreadsheet = spreadsheetSeed(tabs, documentId);
  if (spreadsheet) return spreadsheet;
  const out: unknown[] = [];
  let first: { tab: Tab; template: string | null } | null = null;
  const templateElements: Tab['elements'] = [];
  const spreadsheets: SpreadsheetAsk[] = [];
  for (const [index, raw] of tabs.entries()) {
    const body = isRecord(raw) && typeof raw.id === 'string' ? sourceOf(raw) : null;
    if (!isRecord(raw) || !body) {
      out.push(raw);
      // A PDF document is its file, however it arrives: its first tab names its kind when the create names none
      // (docs/specs/013-workspace/default-folders.md "Creation intent").
      if (index === 0 && isRecord(raw) && isPdfTab(raw))
        first = { tab: raw as Tab, template: null };
      continue;
    }
    const tabId = raw.id as string;
    const { graph: _g, mermaid: _m, template, ...rest } = raw;
    // A spreadsheet template among other tabs: an empty tab, linking the spreadsheet the route makes.
    if (isSpreadsheetTemplateKind(template)) {
      const sheet = sheetTemplateOfKind(template);
      const own =
        typeof raw.name === 'string' && !isDefaultTabName(raw.name) ? raw.name.trim() : '';
      const name = own || sheetTemplateName(sheet);
      out.push({ ...rest, id: tabId, name, elements: [] });
      spreadsheets.push({ tabId, template: sheet, name });
      console.info('[documents] seeded spreadsheet asked', { documentId, tabId, template });
      if (index === 0)
        first = {
          tab: { id: tabId, name, elements: [], kind: 'dashboard', opensIn: 'plan' },
          template: null,
        };
      continue;
    }
    const compiled = applyReplace(null, body, {
      tabId,
      name: seededTabName(typeof raw.name === 'string' ? raw.name : 'Tab', template),
      ...(typeof raw.theme === 'string' ? { themeId: raw.theme } : {}),
      log: engineLog({ documentId, tabId }),
    });
    if ('errors' in compiled) {
      console.info('[documents] seeded tab refused', {
        documentId,
        tabId,
        code: compiled.errors[0]?.code,
      });
      const refusal = engineRefusal(compiled.errors);
      return { refusal: { status: refusal.status, body: { ...refusal.body, tabId } } };
    }
    console.info('[documents] seeded tab compiled', {
      documentId,
      tabId,
      source: Object.keys(body)[0],
    });
    out.push({ ...rest, ...compiled.tab });
    // A template of several tabs (docs/specs/026-plan/plan-templates.md "How a template with tabs is
    // made"): the replace filled this tab with its first; the rest follow it, each with a fresh id.
    if (typeof template === 'string' && isTemplateKind(template)) {
      templateElements.push(...compiled.tab.elements);
      const [, ...built] = buildTemplateTabs(
        { id: tabId, name: compiled.tab.name },
        template,
        () => crypto.randomUUID(),
        typeof raw.theme === 'string' ? raw.theme : undefined,
      );
      out.push(...built);
      for (const f of built) templateElements.push(...f.elements);
      // A companion template's sheet is a spreadsheet of its own, linked after its drawing.
      const companion = companionSheetOf(template);
      if (companion)
        spreadsheets.push({ tabId, template: companion.template, name: companion.name });
    }
    if (index === 0)
      first = { tab: compiled.tab, template: typeof template === 'string' ? template : null };
  }
  const family =
    first?.template && isTemplateKind(first.template) ? templateFamilyOf(first.template) : null;
  return {
    tabs: out,
    intent: first ? creationIntentOf(first.tab, family) : null,
    templateElements,
    spreadsheets,
  };
}
