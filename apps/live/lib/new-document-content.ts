// What a new cloud document is made of (docs/specs/007-editor/new-document-route.md): the template's tabs, the
// first named after its template unless the template names it, the card types its boards use, and a Plan
// template's example cards; or, for no template, one blank tab in the theme's backdrop. Shared by /new and the
// workspace frame's New document (docs/specs/013-workspace/workbench-embeds.md, WB58), so a document
// made in either is the same document.
import type { SheetCreateRequest } from '@livedoc/api-schema';
import type { Tab } from '@livedoc/document';
import type { WorkbookRecord } from '@livedoc/sheets';
import { catalogueWithBoardTypes, type ItemCreate, type ItemTypeCatalogue } from '@livedoc/items';
import {
  companionDiagramName,
  formTemplateStarter,
  isFormTemplateKind,
  isPlanTemplateKind,
  isSpreadsheetTemplateKind,
  type TemplateKind,
} from '@livedoc/templates';
import { debugLog } from '@/lib/debug-log';
import { markPendingCompanionSpreadsheet } from '@/lib/pending-companion-spreadsheet';
import { markPendingFormStart } from '@/lib/pending-form-start';
import { buildTemplatedTabs } from '@/lib/template-builders';
import { templateTabName } from '@/lib/template-tab-name';
import { getTheme } from '@/lib/themes';

export type NewDocumentContent = {
  // The template's tabs, or null for no template.
  tabs: Tab[] | null;
  // The tab that opens: the template's first, or the blank one.
  tab: Tab;
  itemTypes: ItemTypeCatalogue | null;
  seedItems: ItemCreate[];
  // A spreadsheet's sheets and workbook record (docs/specs/029-sheets/spreadsheet.md "Making a spreadsheet").
  sheets?: SheetCreateRequest[];
  workbook?: WorkbookRecord;
  // A text document template's writing, as its tab's whole state (docs/specs/034-text-documents/starting-and-finding.md
  // "The template gallery's text documents").
  textDocuments?: { tabId: string; state: Uint8Array }[];
};

// `templateChosen` marks the blank tab as decided (Skip, Start Blank): its start stays closed. A blank the editor
// should open on its start, with the templates, leaves it out.
export async function newDocumentContent(input: {
  templateKind: TemplateKind | null;
  themeId: string;
  tabId: string;
  via: string;
  templateChosen?: boolean;
}): Promise<NewDocumentContent> {
  const { templateKind, themeId, tabId, via, templateChosen = true } = input;
  // A spreadsheet template makes a spreadsheet (docs/specs/029-sheets/templates.md "What one makes"); the engine that
  // fills it loads only for one.
  if (isSpreadsheetTemplateKind(templateKind)) {
    // Blank Spreadsheet makes the blank one, as `?kind=spreadsheet` does.
    if (templateKind === 'blank-spreadsheet')
      return (await import('@/lib/spreadsheet/spreadsheet-document')).spreadsheetDocumentContent(
        tabId,
      );
    const { spreadsheetTemplateContent } =
      await import('@/lib/spreadsheet/spreadsheet-template-content');
    const content = spreadsheetTemplateContent(tabId, templateKind);
    if (content) {
      debugLog('[sheets] spreadsheet.template_content', { template: templateKind, via });
      return content;
    }
    console.warn('[sheets] spreadsheet.template_unreadable', { template: templateKind, via });
    throw new Error(`spreadsheet template ${templateKind} could not be made`);
  }
  // A template may make several tabs (docs/specs/026-plan/plan-templates.md); the first opens.
  const built = templateKind ? buildTemplatedTabs(templateKind, themeId, tabId, 'Tab 1') : null;
  // A form template: the editor starts its form on the tab once it opens (lib/pending-form-start.ts).
  if (templateKind && isFormTemplateKind(templateKind))
    markPendingFormStart(tabId, formTemplateStarter(templateKind));
  // A companion template's spreadsheet: the editor makes and links it once the drawing's tab is open
  // (docs/specs/029-sheets/templates.md "A companion template in the editor and New Document", D524).
  if (templateKind && companionDiagramName(templateKind)) {
    markPendingCompanionSpreadsheet(tabId, templateKind);
    debugLog('[sheets] companion.pending', { template: templateKind, via });
  }
  // The first tab is named after its template unless the template names it (template-tab-name.ts).
  const tabs =
    built && templateKind && built[0]!.name === 'Tab 1'
      ? [
          { ...built[0]!, name: templateTabName(templateKind, built[0]!) ?? 'Tab 1' },
          ...built.slice(1),
        ]
      : built;
  // A Plan template's boards bring their card types (docs/specs/026-plan/plan-templates.md "Card types a template
  // uses"): the document is made with them. Null (the default types) for every other template.
  const itemTypes = tabs
    ? catalogueWithBoardTypes(
        null,
        tabs.flatMap((t) => t.elements),
      )
    : null;
  if (itemTypes) debugLog('[item-types] brought', { types: itemTypes.types.length, via });
  // Its worked example cards, dated from today (docs/specs/026-plan/plan-templates.md "Example cards"): none for
  // any template but a Plan template with boards. Loaded only for a Plan template, so their data stays out of the
  // first load.
  const seedItems =
    templateKind && isPlanTemplateKind(templateKind)
      ? await import('@livedoc/templates/plan-template-seeds').then((m) =>
          m.planTemplateSeedItems(templateKind, m.seedToday()),
        )
      : [];
  if (seedItems.length) debugLog('[plan] seed cards', { cards: seedItems.length, via });
  const theme = getTheme(themeId);
  const tab: Tab = tabs
    ? tabs[0]!
    : {
        // A blank canvas with the theme's backdrop, so the editor loads in the person's style with no seeded
        // elements.
        id: tabId,
        name: 'Tab 1',
        elements: [],
        theme: themeId,
        backgroundColor: theme.backgroundColor,
        backgroundPattern: theme.backgroundPattern,
        patternColor: theme.patternColor,
        ...(theme.backgroundOpacity != null ? { backgroundOpacity: theme.backgroundOpacity } : {}),
        ...(templateChosen ? { templateChosen: true } : {}),
      };
  return { tabs, tab, itemTypes, seedItems };
}
