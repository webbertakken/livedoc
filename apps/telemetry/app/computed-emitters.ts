// Test support for metric-emitters.test.ts: the values each COMPUTED emitter
// can send. The emitter scan (emitter-scan.ts) knows a computed emit site
// exists but not what its type will be, and "some chart counts this
// category·action" is not enough: `UI·Changed·Presentation-<field>` sat on
// no chart at all, and the photo import's `AI·Used·Photo*` inflated a card
// about the AI panel, both unseen because a chart existed on the pair.
//
// So every computed site is declared here by `<path> <Category>·<Action>`,
// with the values it can send. Where the set is closed and written down
// somewhere, the values are read from that source, so they cannot drift;
// where it is open (an article slug, a page path, a status code), `open`
// says why and the values are representative samples. The test fails on a
// computed site with no entry, an entry with no site, or a value no chart
// counts.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  ALL_CTA_SOURCES,
  apiErrorTypes,
  KNOWN_ERROR_NAMES,
  ALL_TIMING_TYPES,
  LEVEL_TELEMETRY_TYPE,
  NOTICE_COMMENT_CHOICES,
  NOTIFICATION_RULE_FREQUENCIES,
  notificationRulesType,
  NOTICE_EDIT_CHOICES,
  noticeSettingType,
  PLACEMENT_DEFAULT_KEYS,
  SHEET_CHANGE_KINDS,
  pascalToken,
  placementDefaultTelemetryType,
} from '@livedoc/api-schema';
import { countedVerbs, SYNC_WATCH_TYPE } from '@livedoc/agent-verbs';
import { SHAPE_KINDS, THEMES as THEME_CATALOGUE } from '@livedoc/document';
import { helpPathTelemetryId } from '@livedoc/help-registry/telemetry';
import { ITEM_TYPE_IDS } from '@livedoc/items';
import { pagesOf } from '@livedoc/next-config/pages';
import { FUNCTION_NAMES } from '@livedoc/sheets';
import { TEMPLATES as TEMPLATE_CATALOGUE } from '@livedoc/templates';
import { TEXT_DOCUMENT_TEMPLATES } from '@livedoc/text-documents/templates';
import { FORM_STARTERS, QUESTION_TYPE_TELEMETRY } from '@livedoc/forms';
import { MCP_TOOL_VERBS } from '@livedoc/agent-verbs/mcp';
import { CANVAS_CONTROLS } from './event-vocab';

type ComputedValues = {
  values: readonly (string | null)[];
  // Why the list is samples rather than the whole set. Unset: it is the set.
  open?: string;
};

const APPS = resolve(import.meta.dirname, '../..');
// apps/live/lib/telemetry.ts titleCaseType.
const titleCase = (id: string) => `${id.charAt(0).toUpperCase()}${id.slice(1)}`;
const read = (path: string) => readFileSync(resolve(APPS, path), 'utf8');

// A spreadsheet file's formats as telemetry names them, and File › Import's locations (apps/live
// open-spreadsheet-file.ts SPREADSHEET_FILE_TELEMETRY, import-words.ts IMPORT_LOCATION_TELEMETRY).
const telemetryNames = (path: string) =>
  [...read(path).matchAll(/^ {2}[a-zA-Z]+: '([A-Z][A-Za-z]+)',$/gm)].map((m) => m[1]!);
const SPREADSHEET_FILE_FORMATS = telemetryNames('live/lib/spreadsheet/open-spreadsheet-file.ts');
const IMPORT_LOCATIONS = telemetryNames('live/lib/spreadsheet/import-words.ts');

// Every quoted token in the first block that follows `marker`.
function tokensAfter(source: string, marker: string, close: string): string[] {
  const start = source.indexOf(marker);
  if (start < 0) return [];
  const block = source.slice(start, source.indexOf(close, start + marker.length));
  return [...block.matchAll(/'([A-Za-z0-9-]+)'/g)].map((m) => m[1]!);
}

// A PDF document's view: its page displays and the ways a zoom is asked for.
const PDF_VIEW = read('live/lib/pdf-document/usePdfView.ts');
const PDF_REFUSALS = read('live/lib/pdf-document/pdf-refusals.ts');
// A PDF's fields, each type's name in telemetry.
const PDF_FIELD_KINDS = tokensAfter(
  read('live/lib/pdf-document/pdf-field-fill.ts'),
  'export type PdfFieldKind =',
  ';',
);
// A PDF's certifications, each as telemetry names it (signing.md "Certified files").
const PDF_CERTIFIED_NAMES = tokensAfter(
  read('live/lib/pdf-document/usePdfCertificateSigning.ts'),
  'const CERTIFIED',
  '}',
).filter((token) => /^[A-Z]/.test(token));
// A PDF's text marks, each kind's name in telemetry.
const PDF_TEXT_MARK_NAMES = tokensAfter(
  read('live/lib/pdf-document/pdf-text-mark.ts'),
  'export const TEXT_MARK_NAMES',
  '}',
).filter((token) => /^[A-Z]/.test(token));
// A PDF's lines and shapes, each kind's name in telemetry.
const PDF_SHAPE_NAMES = tokensAfter(
  read('live/lib/pdf-document/pdf-shape.ts'),
  'export const SHAPE_NAMES',
  '}',
).filter((token) => /^[A-Z]/.test(token));

// A PDF's Text and Callout, each kind's name in telemetry.
const PDF_TYPED_NAMES = tokensAfter(
  read('live/lib/pdf-document/pdf-typed.ts'),
  'export const TYPED_NAMES',
  '}',
).filter((token) => /^[A-Z]/.test(token));

// A PDF's stamps, each category's name in telemetry.
const PDF_STAMP_KINDS = tokensAfter(
  read('live/lib/pdf-document/pdf-stamp.ts'),
  'export const stampKindName',
  '=>',
);

// Where a PDF's link added in Editing goes, each as telemetry names it (objects.md "Telemetry and observability").
const PDF_LINK_TYPES = tokensAfter(
  read('live/lib/pdf-document/pdf-link-editing.ts'),
  'export const PDF_LINK_TYPES',
  '}',
).filter((token) => /^[A-Z]/.test(token));

// The field tools, each field type's name in telemetry (building-fields.md "Telemetry and observability").
const PDF_FIELD_TOOL_NAMES = tokensAfter(
  read('live/lib/pdf-document/pdf-field-tools.ts'),
  'export const FIELD_TOOL_NAMES',
  '}',
).filter((token) => /^[A-Z]/.test(token));

// A PDF's fill marks and their tools, each one's name in telemetry (fields.md "Telemetry and observability").
const PDF_FILL_MARK_NAMES = tokensAfter(
  read('../packages/pdf-documents/src/fill-mark.ts'),
  'export const FILL_MARK_LABELS',
  '}',
).filter((token) => /^[A-Z]/.test(token));
const PDF_FILL_TOOL_NAMES = tokensAfter(
  read('live/lib/pdf-document/pdf-fill-pick.ts'),
  'export const FILL_TOOL_NAMES',
  '}',
).filter((token) => /^[A-Z]/.test(token));

// Every kind of mark, each kind's name in telemetry.
const PDF_MARK_KIND_NAMES = tokensAfter(
  read('live/lib/pdf-document/pdf-mark-change.ts'),
  'export const MARK_KIND_NAMES',
  '}',
).filter((token) => /^[A-Z]/.test(token));

// The Drive mirror's inbound change types and Open with outcomes.
// The Timeline's filter categories (packages/ui/src/timeline/eventCategory.ts), sent by a chip.
const TIMELINE_CATEGORIES = [
  'comments',
  'new',
  'edits',
  'renames',
  'deletions',
  'sharing',
  'actions',
  'teams',
  'filing',
  'account',
  'other',
];

const DRIVE_INBOUND_TYPES = tokensAfter(
  read('live/lib/drive/plan-inbound.ts'),
  'export type InboundType',
  ';',
);
const DRIVE_OPEN_WITH_TYPES = tokensAfter(
  read('live/lib/drive/open-with-state.ts'),
  'export function openWithTelemetryType',
  '{',
);

// The Inbox's filter tokens and row kinds (docs/specs/013-workspace/inbox.md §6), from its model.
const INBOX_MODEL = read('live/components/panels/inbox/inbox-entries.ts');
const INBOX_FILTER_TYPES = tokensAfter(INBOX_MODEL, 'export const INBOX_FILTER_TELEMETRY', '};');
const INBOX_ROW_KINDS = tokensAfter(INBOX_MODEL, 'export type InboxEntryKind', ';');

// The api's email templates: `export type EmailKind = 'Welcome' | ...;`.
const EMAIL_KINDS = tokensAfter(read('api/src/email/templates.ts'), 'export type EmailKind', ';');

// The verbs the CLI counts (packages/agent-verbs), as their `Cli·Used` types, and `sync --watch`'s own.
const CLI_VERBS = [...countedVerbs().map((v) => pascalToken(v.id)), SYNC_WATCH_TYPE];

// Each tool the MCP server registers, from its verb (packages/agent-verbs mcp-tools.ts), as pascalToken(name).
const MCP_TOOLS = MCP_TOOL_VERBS.map((v) => pascalToken(v.mcp.tool));

// The Appearance settings' labels (packages/ui appearance-cycle.ts), the
// editor's `UI·Toggled` type on an explicit pick.
const APPEARANCE_LABELS = tokensAfter(
  read('../packages/ui/src/appearance/appearance-cycle.ts'),
  'export const APPEARANCE_LABEL',
  '};',
);

// The Explorer sidebar row kinds: `Sidebar.<Row>` on the page and `ExplorerPanel.<Row>` in the
// editor's panel, per SidebarTelemetryRow member.
const SIDEBAR_ROW_KINDS = tokensAfter(
  read('live/app/explorer/sidebar/sidebar-telemetry.ts'),
  'export type SidebarTelemetryRow',
  ';',
);
const SIDEBAR_ROWS = ['Sidebar', 'ExplorerPanel'].flatMap((prefix) =>
  SIDEBAR_ROW_KINDS.map((row) => `${prefix}.${row}`),
);

// The Explorer filters' facets (docs/specs/013-workspace/explorer-filters.md "Telemetry"): the
// values of LENS_TELEMETRY_TYPES, whose keys are lower case.
const LENS_FACETS = tokensAfter(
  read('../packages/explorer-lens/src/dimensions.ts'),
  'export const LENS_TELEMETRY_TYPES',
  '}',
).filter((token) => /^[A-Z]/.test(token));

// How a selection of two or more documents was made (docs/specs/013-workspace/explorer-selection.md "Telemetry"):
// `Selection.<SelectionVia>`.
const SELECTION_VIAS = tokensAfter(
  read('live/app/explorer/useExplorerSelection.ts'),
  'export type SelectionVia',
  ';',
).map((via) => `Selection.${via}`);

// The Explorer's designs and its origin switch (docs/specs/013-workspace/explorer-designs.md "Telemetry"): their
// labels, as the live app names them.
const EXPLORER_DESIGN_TYPES = tokensAfter(
  read('live/app/explorer/designs/explorer-design.ts'),
  'export const DESIGN_LABELS',
  '};',
).map((label) => `Design.${label}`);
const EXPLORER_ORIGIN_TYPES = tokensAfter(
  read('live/app/explorer/designs/kit/origin.ts'),
  'export const ORIGIN_LABELS',
  '};',
).map((label) => `Origin.${label.replace(' ', '')}`);

// The Trash a Trash action happened in: TrashGroup's `telemetryType`.
const TRASH_TYPES = tokensAfter(read('live/lib/trash-groups.ts'), 'telemetryType:', ';');

// One closed value per default folder key (placementDefaultTelemetryType).
const DEFAULT_FOLDER_TYPES = PLACEMENT_DEFAULT_KEYS.map(placementDefaultTelemetryType);

// The presenter settings: `Presentation-<field>` per PresentationConfig key.
const PRESENTATION_FIELDS = (() => {
  const source = read('live/lib/presentation-config.ts');
  const start = source.indexOf('export type PresentationConfig = {');
  const block = source.slice(start, source.indexOf('\n};', start));
  return [...block.matchAll(/^ {2}([a-zA-Z]+)\??:/gm)].map((m) => `Presentation-${m[1]}`);
})();

// The Settings dialog's presenter rows (settings-catalogue.ts presentingToggle / presentingChoice): a toggle sends
// `Presentation-<field>On|Off` for each boolean field, a choice `Presentation-<field><Option>` (choiceTelemetryType).
const PRESENTATION_SETTINGS = (() => {
  const source = read('live/lib/presentation-config.ts');
  const start = source.indexOf('export type PresentationConfig = {');
  const block = source.slice(start, source.indexOf('\n};', start));
  const fields = [...block.matchAll(/^ {2}([a-zA-Z]+)\??: ([A-Za-z]+);/gm)].map(
    (m) => [m[1]!, m[2]!] as const,
  );
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  const unionOf = (type: string) => {
    const m = new RegExp(`export type ${type} = ([^;]+);`).exec(source);
    return m ? [...m[1]!.matchAll(/'([^']+)'/g)].map((x) => x[1]!) : [];
  };
  const seconds = [...source.matchAll(/\{ seconds: (\d+),/g)].map((m) => m[1]!);
  return {
    toggled: fields
      .filter(([, type]) => type === 'boolean')
      .flatMap(([f]) => [`Presentation-${f}On`, `Presentation-${f}Off`]),
    changed: [
      ...fields
        .filter(([, type]) => type !== 'boolean' && type !== 'number')
        .flatMap(([f, type]) => unionOf(type).map((o) => `Presentation-${f}${cap(o)}`)),
      ...seconds.map((n) => `Presentation-autoAdvanceSeconds${n}`),
    ],
  };
})();

// The photo import's detector tokens (apps/live photo-model/telemetry.ts):
// PhotoDetectHybrid<Backend> or PhotoDetectClassical<Reason>.
const PHOTO_DETECTORS = (() => {
  const source = read('live/lib/photo-model/telemetry.ts');
  // The records map an id to its token; keep the tokens (capitalised).
  const tokens = (marker: string) =>
    tokensAfter(source, marker, '};').filter((t) => /^[A-Z]/.test(t));
  return [
    ...tokens('const BACKEND').map((b) => `PhotoDetectHybrid${b}`),
    ...tokens('const FAILURE').map((r) => `PhotoDetectClassical${r}`),
  ];
})();

// The image picker's search failures (apps/live image-search/telemetry.ts):
// every `ImageSearch.<Reason>` token in its fixed tables.
const IMAGE_SEARCH_WARNINGS = [
  ...new Set(
    [...read('live/lib/image-search/telemetry.ts').matchAll(/'(ImageSearch\.[A-Za-z.]+)'/g)].map(
      (m) => m[1]!,
    ),
  ),
];

// The welcome tour's steps, in order, as tourStepTelemetryType makes them
// (apps/live tour-steps.ts). The welcome card sends no step view.
export const TOUR_STEP_SOURCE: string[] = [
  ...read('live/components/tour/tour-steps.ts').matchAll(/^ {4}id: '([a-z-]+)',/gm),
]
  .map((m) => m[1]!)
  .filter((id) => id !== 'welcome')
  .map(
    (id) =>
      `TourStep${id
        .split('-')
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join('')}`,
  );

// The Plan tour's steps, as planTourStepTelemetryType makes them (apps/live plan-tour-steps.ts,
// docs/specs/026-plan/plan-tour.md), both tracks; the two outros share one id. The welcome card sends no step view.
const PLAN_TOUR_STEP_SOURCE: string[] = [
  ...new Set(
    [...read('live/components/tour/plan-tour-steps.ts').matchAll(/^ {4}id: '([a-z-]+)',/gm)].map(
      (m) => m[1]!,
    ),
  ),
]
  .filter((id) => id !== 'welcome')
  .map(
    (id) =>
      `PlanTourStep${id
        .split('-')
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join('')}`,
  );

// The Workshop tour's steps, as workshopTourStepTelemetryType makes them (apps/live
// workshop-tour-steps.ts, docs/specs/012-collaboration/workshop-tour.md). The welcome card sends no step view.
const WORKSHOP_TOUR_STEP_SOURCE: string[] = [
  ...read('live/components/tour/workshop-tour-steps.ts').matchAll(/^ {4}id: '([a-z-]+)',/gm),
]
  .map((m) => m[1]!)
  .filter((id) => id !== 'welcome')
  .map(
    (id) =>
      `WorkshopTourStep${id
        .split('-')
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join('')}`,
  );

// The Draw tour's steps, as drawTourStepTelemetryType makes them (apps/live draw-tour-steps.ts,
// docs/specs/023-draw-mode/draw-tour.md). The welcome card sends no step view.
// The Sankey tour (docs/specs/007-editor/element-tours.md): its canvas steps, then the Flows dialog's Show Me steps
// it runs inside the dialog (each `flows-` prefixed), then its closing card.
const pascal = (id: string) =>
  id
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
const SANKEY_TOUR_STEP_SOURCE: string[] = [
  ...[
    ...read('live/components/tour/sankey-element-tour-steps.ts').matchAll(
      /canvasStep\(\s*'([a-z-]+)'/g,
    ),
  ].map((m) => m[1]!),
  ...[
    ...read('live/components/tour/sankey-flows-tour-steps.ts').matchAll(/step\(\s*'([a-z-]+)'/g),
  ].map((m) => `flows-${m[1]!}`),
  'outro',
].map((id) => `SankeyTourStep${pascal(id)}`);

// A concept graphic's tour (docs/specs/007-editor/element-tours.md): its steps file's builders and any step of its own
// (`id: '…'`), then its closing card.
const conceptTourSteps = (token: string, file: string): string[] =>
  [
    ...[
      ...read(`live/components/tour/${file}`).matchAll(
        /(?:(?:onGraphic|addRowStep|inTheMenu|onCanvas|inDialog)\(\s*|menuStep\(\s*\w+,\s*|\bid: )'([a-z-]+)'/g,
      ),
    ].map((m) => m[1]!),
    'outro',
  ].map((id) => `${token}Step${pascal(id)}`);

// Every element tour (ElementTourHost runs them all): its token, from the registry, and its steps.
export const ELEMENT_TOUR_TOKENS: string[] = [
  ...read('live/components/tour/element-tour-defs.ts').matchAll(/token: '(\w+)'/g),
].map((m) => m[1]!);

export const ELEMENT_TOUR_STEP_SOURCE: string[] = [
  ...SANKEY_TOUR_STEP_SOURCE,
  ...conceptTourSteps('LayerStackTour', 'layer-stack-tour-steps.ts'),
  ...conceptTourSteps('PyramidTour', 'pyramid-tour-steps.ts'),
  ...conceptTourSteps('FunnelTour', 'funnel-tour-steps.ts'),
  ...conceptTourSteps('CycleTour', 'cycle-tour-steps.ts'),
  ...conceptTourSteps('HubTour', 'hub-tour-steps.ts'),
  ...conceptTourSteps('OnionTour', 'onion-tour-steps.ts'),
  ...conceptTourSteps('TimelineTour', 'timeline-tour-steps.ts'),
  ...conceptTourSteps('ChevronsTour', 'chevrons-tour-steps.ts'),
  ...conceptTourSteps('MindMapTour', 'mind-node-tour-steps.ts'),
  ...conceptTourSteps('FlowchartTour', 'flowchart-tour-steps.ts'),
  ...conceptTourSteps('OrgChartTour', 'org-chart-tour-steps.ts'),
  ...conceptTourSteps('SequenceTour', 'sequence-tour-steps.ts'),
  ...conceptTourSteps('ChartTour', 'chart-tour-steps.ts'),
  ...conceptTourSteps('StackTour', 'stack-tour-steps.ts'),
  ...conceptTourSteps('EntityTour', 'entity-tour-steps.ts'),
  ...conceptTourSteps('TabWindowTour', 'tab-window-tour-steps.ts'),
  ...conceptTourSteps('LaneTour', 'lane-tour-steps.ts'),
  ...conceptTourSteps('BoundaryTour', 'boundary-tour-steps.ts'),
  ...conceptTourSteps('DiagramKeyTour', 'diagram-key-tour-steps.ts'),
  ...conceptTourSteps('PortalTour', 'portal-tour-steps.ts'),
];

const DRAW_TOUR_STEP_SOURCE: string[] = [
  ...read('live/components/tour/draw-tour-steps.ts').matchAll(/^ {4}id: '([a-z-]+)',/gm),
]
  .map((m) => m[1]!)
  .filter((id) => id !== 'welcome')
  .map(
    (id) =>
      `DrawTourStep${id
        .split('-')
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join('')}`,
  );

// The Forms tour's steps, as formTourStepTelemetryType makes them (apps/live form-tour-steps.ts,
// docs/specs/030-forms/forms.md "The Forms tour"). Its steps are top-level consts, so their ids sit two spaces in.
// The welcome card sends no step view.
const FORM_TOUR_STEP_SOURCE: string[] = [
  ...read('live/components/tour/form-tour-steps.ts').matchAll(/^ {2}id: '([a-z-]+)',/gm),
]
  .map((m) => m[1]!)
  .filter((id) => id !== 'welcome')
  .map(
    (id) =>
      `FormTourStep${id
        .split('-')
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join('')}`,
  );

// The Spreadsheet tour's steps, as spreadsheetTourStepTelemetryType makes them (apps/live spreadsheet-tour-steps.ts,
// docs/specs/029-sheets/spreadsheet-tour.md). Its steps sit in one list, so their ids sit four spaces in.
const SPREADSHEET_TOUR_STEP_SOURCE: string[] = [
  ...read('live/components/tour/spreadsheet-tour-steps.ts').matchAll(/^ {4}id: '([a-z-]+)',/gm),
]
  .map((m) => m[1]!)
  .map(
    (id) =>
      `SpreadsheetTourStep${id
        .split('-')
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join('')}`,
  );

// The Avatar tour's steps, as avatarTourStepTelemetryType makes them (apps/live avatar-tour-steps.ts,
// docs/specs/008-canvas/avatar-tour.md). The welcome card sends no step view.
const AVATAR_TOUR_STEP_SOURCE: string[] = [
  ...read('live/components/tour/avatar-tour-steps.ts').matchAll(/^ {4}id: '([a-z-]+)',/gm),
]
  .map((m) => m[1]!)
  .filter((id) => id !== 'welcome')
  .map(
    (id) =>
      `AvatarTourStep${id
        .split('-')
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join('')}`,
  );

// Plan items name their type (titleCaseType of an item type id); set-up changes name the part.
const PLAN_ITEM_TYPES = [...ITEM_TYPE_IDS.map(titleCase), 'Other'];
const PLAN_SETUP_PARTS = [
  'Title',
  'BoardSetUp',
  'ColumnAdded',
  'ColumnAddedExisting',
  'ColumnRenamed',
  'ColumnReordered',
  'ColumnRemoved',
  'ColumnColour',
  'WipLimit',
  'ColumnWidth',
  'DoneColumn',
  'Swimlanes',
  'Scope',
  'CardFields',
  'CardSize',
  'PlanCardSize',
  'AddTypes',
  'Widgets',
  'Voting',
  'VoteBudget',
  'HideWriting',
];
// Every page of the help centre by its telemetry id: its articles, and the landings between them.
const SLUGS = [
  ...new Set(
    pagesOf(resolve(APPS, 'help/app'))
      .map(helpPathTelemetryId)
      .filter((id) => id !== ''),
  ),
];
// themeTelemetryLabel(themeId): a built-in theme's label, or Custom.
const THEMES = [...THEME_CATALOGUE.map((theme) => theme.label), 'Custom', 'Unknown'];
const TEMPLATES = TEMPLATE_CATALOGUE.map((template) => titleCase(template.kind));
// Every element's name in telemetry: what elementTelemetryType names itself, and each shape.
const ELEMENT_TELEMETRY = read('live/lib/element-telemetry.ts');
const SHAPE_TOKENS = new Map(
  [
    ...ELEMENT_TELEMETRY.slice(ELEMENT_TELEMETRY.indexOf('const SHAPE_TOKENS'))
      .split('\n};')[0]!
      .matchAll(/^ {2}'?([a-z-]+)'?: '([A-Za-z]+)',$/gm),
  ].map((m) => [m[1]!, m[2]!]),
);
const ELEMENT_KINDS = [
  ...new Set([
    ...[
      ...ELEMENT_TELEMETRY.matchAll(
        /return (?:[^;'\n]*\? )?'([A-Z][A-Za-z]+)'(?: : '([A-Z][A-Za-z]+)')?;/g,
      ),
    ].flatMap((m) => [m[1]!, m[2] ?? m[1]!]),
    ...[...SHAPE_KINDS].map((kind) => SHAPE_TOKENS.get(kind) ?? titleCase(kind)),
    ...tokensAfter(ELEMENT_TELEMETRY, 'export const COMPONENT_TELEMETRY', '};'),
    'Icon',
  ]),
];
// The parts of an error's type, each from its own list (packages/api-schema error-telemetry.ts).
const ERROR_NAMES = [...KNOWN_ERROR_NAMES, 'NonError', 'Other'];
const ERROR_AREAS = tokensAfter(
  read('live/components/primitives/AreaErrorBoundary.tsx'),
  'type ErrorArea =',
  ';',
);
const API_ERRORS = [
  ...apiErrorTypes(),
  'Auth.NoSessionToken',
  ...ERROR_NAMES.flatMap((name) => [`SaveFailed.${name}`, `LoadFailed.Sheets.${name}`]),
];
const API_ERROR_WHY =
  "a rare status, a refusal's own code and a route below its resource, which reflexEvent leaves out";

// Where a changeset came from, read off the front door's own type so the list cannot drift.
const AGENT_FRONT_DOORS = tokensAfter(
  read('api/src/changesets/front-door.ts'),
  'export type FrontDoor =',
  ';',
);

// A Settings category's id (settings-icons.tsx), which names what its pane opened.
const SETTINGS_ICONS = read('live/components/dialogs/settings/settings-icons.tsx');
const SETTINGS_CATEGORY_IDS = ['type SettingsIconId =', 'type SettingsSubcategoryId ='].flatMap(
  (marker) => tokensAfter(SETTINGS_ICONS, marker, ';'),
);
// The formatting commands of a note (useRichTextFormatActions.ts): each toggle of a run, and those it names itself.
const RICH_TEXT_COMMANDS = [
  ...tokensAfter(
    read('../packages/document/src/rich-text.ts'),
    'export type RunBoolKey =',
    ';',
  ).map(titleCase),
  'Colour',
  'Highlight',
  'Link',
  'List',
  'Heading',
  'TitleCaption',
];
const BACKGROUND_PATTERNS = tokensAfter(
  read('../packages/document/src/index.ts'),
  'export type BackgroundPattern =',
  ';',
).map(titleCase);

export const COMPUTED_EMITTERS: Record<string, ComputedValues> = {
  // A share link's access level (docs/specs/013-workspace/share-roles.md), from LEVEL_TELEMETRY_TYPE.
  'apps/api/src/routes/share.ts Document·Joined': { values: Object.values(LEVEL_TELEMETRY_TYPE) },
  // The api worker.
  'apps/api/src/email/client.ts Email·Sent': { values: EMAIL_KINDS },
  // A text document email's count of comments (docs/specs/034-text-documents/review.md "Notifications").
  'apps/api/src/text-documents/text-document-notice-send.ts Comment·Notified': {
    values: ['One', 'TwoToFive', 'SixPlus'],
  },
  'apps/api/src/email/client.ts Error·Api': {
    values: ['Http500.SendEmail', 'Http429.SendEmail'],
    open: 'Http<status>.SendEmail, any status Resend answers',
  },
  // Agent changesets (docs/specs/024-agents/agent-changesets.md), typed by the front door
  // (apps/api/src/changesets/front-door.ts).
  ...Object.fromEntries(
    ['Applied', 'Conflicted', 'Held', 'Reverted'].map((action) => [
      `apps/api/src/changesets/after.ts Agent·${action}`,
      { values: AGENT_FRONT_DOORS },
    ]),
  ),
  // Agent presence (docs/specs/024-agents/agent-presence.md), typed by the same front door.
  'apps/api/src/routes/agent-presence-routes.ts Agent·Present': { values: AGENT_FRONT_DOORS },
  'apps/api/src/request-failure.ts Error·Api': {
    values: ['Internal.Put.Documents.Tabs', 'Internal.Get.Documents'],
    open: 'Internal.<Method>.<Route>, the route the worker was serving',
  },

  // The device sign-in page counts which built-in client signed in (docs/specs/015-api/mcp-server.md §3).
  'apps/live/app/oauth/device/page.tsx Token·Created': { values: ['Cli', 'Runa'] },

  // The CLI (apps/cli).
  'apps/cli/src/telemetry.ts Cli·Used': { values: CLI_VERBS },
  'apps/cli/src/telemetry.ts Error·Api': {
    values: ['Http503.TabView', 'Internal.DocumentLs'],
    open: 'a status or Internal, plus the command that failed',
  },

  // The MCP worker.
  'apps/mcp/src/tool-annotations.ts Mcp·Used': { values: MCP_TOOLS },
  'apps/mcp/src/api.ts Error·Api': {
    values: ['Http503.CreateDocument', 'Internal.ReadDocument'],
    open: 'a status or Internal, plus the tool that failed',
  },

  // The help centre.
  'apps/help/components/ArticleShell.tsx Help·View': { values: SLUGS },
  'apps/help/components/useArticleVote.ts Help·Helpful': { values: SLUGS },
  'apps/help/components/useArticleVote.ts Help·Unhelpful': { values: SLUGS },

  // Shared packages.
  'packages/telemetry-client/src/index.ts Error·Client': {
    values: ['Uncaught.Document.TypeError', 'UnhandledRejection.Explorer.Error'],
    open: 'a kind, the page it happened on, and the error name',
  },
  'packages/ui/src/PageViewTracker.tsx Page·View': {
    values: ['/', '/document', '/explorer/timeline', '/help/canvas/links', '/telemetry'],
    open: 'the page path, ids and query strings stripped',
  },

  // The editor.
  'apps/live/app/document/[id]/useElementCreation.ts Element·Added': {
    values: ELEMENT_KINDS,
  },
  'apps/live/app/document/[id]/useSlideDeck.ts UI·Changed': { values: PRESENTATION_FIELDS },
  // A picture put in a text document, by where it came from (docs/specs/034-text-documents/objects.md "Inserting").
  'apps/live/components/text-document/useTextDocumentPictures.tsx Element·Added': {
    values: ['Upload', 'Gallery', 'Search', 'Paste', 'Drop'].map(
      (from) => `TextDocumentImage${from}`,
    ),
  },
  // A text document's notification setting saved (docs/specs/034-text-documents/review.md "Notifications").
  'apps/live/components/text-document/useTextDocumentNotifications.tsx Document·Changed': {
    values: NOTICE_COMMENT_CHOICES.flatMap((comments) =>
      NOTICE_EDIT_CHOICES.map(
        (edits) => `TextDocumentNotices${noticeSettingType({ comments, edits })}`,
      ),
    ),
  },
  // The same choice, made through an email's settings link.
  'apps/live/components/notifications/NoticeLinkSettings.tsx Document·Changed': {
    values: NOTICE_COMMENT_CHOICES.flatMap((comments) =>
      NOTICE_EDIT_CHOICES.map(
        (edits) => `TextDocumentNotices${noticeSettingType({ comments, edits })}`,
      ),
    ),
  },
  // A spreadsheet's notification rules saved (docs/specs/029-sheets/settings.md "Notification rules"), in the editor
  // and through an email's link.
  'apps/live/components/spreadsheet/notifications/useSpreadsheetNotifications.tsx Spreadsheet·Changed':
    {
      values: NOTIFICATION_RULE_FREQUENCIES.flatMap((changes) =>
        NOTIFICATION_RULE_FREQUENCIES.map(
          (form) => `NotificationRules${notificationRulesType({ changes, form })}`,
        ),
      ),
    },
  'apps/live/components/notifications/NoticeLinkSettings.tsx Spreadsheet·Changed': {
    values: NOTIFICATION_RULE_FREQUENCIES.flatMap((changes) =>
      NOTIFICATION_RULE_FREQUENCIES.map(
        (form) => `NotificationRules${notificationRulesType({ changes, form })}`,
      ),
    ),
  },
  // A person's view of a PDF document (docs/specs/035-pdf-documents/reading-surface.md "Telemetry"): the page display,
  // read from the hook's own names, and how a zoom was asked for, from its `PdfZoomWay`.
  'apps/live/lib/pdf-document/usePdfView.ts Pdf·Changed': {
    values: [
      ...tokensAfter(PDF_VIEW, 'const DISPLAY_TELEMETRY', '};')
        .filter((token) => /^[A-Z]/.test(token))
        .map((name) => `PageDisplay.${name}`),
      'PageDisplay.CoverShown',
      'PageDisplay.CoverHidden',
      'RotateView.Clockwise',
      'RotateView.Counterclockwise',
    ],
  },
  // A field filled (docs/specs/035-pdf-documents/fields.md "Telemetry and observability": `Field.<Type>`), each type's
  // name read from the fill's own `PdfFieldKind`.
  'apps/live/lib/pdf-document/pdf-field-fill.ts Pdf·Changed': {
    values: PDF_FIELD_KINDS.map((kind) => `Field.${kind}`),
  },
  'apps/live/lib/pdf-document/usePdfView.ts Pdf·Zoomed': {
    values: tokensAfter(PDF_VIEW, 'export type PdfZoomWay =', ';'),
  },
  // A text mark made and a text tool taken in hand (docs/specs/035-pdf-documents/marks.md "Telemetry and
  // observability"), each kind's name read from the tools' own table; a shape tool's from the shapes', a typing tool's
  // from the Text and Callout's.
  'apps/live/lib/pdf-document/usePdfMarkTools.ts Pdf·Added': {
    values: PDF_TEXT_MARK_NAMES.map((name) => `Mark.${name}`),
  },
  'apps/live/lib/pdf-document/usePdfMarkTools.ts Pdf·Selected': {
    values: [
      ...PDF_TEXT_MARK_NAMES,
      ...PDF_SHAPE_NAMES,
      ...PDF_TYPED_NAMES,
      ...PDF_FILL_TOOL_NAMES,
    ].map((name) => `Tool.${name}`),
  },
  // A Text or a Callout made, and the fill marks' Text (fields.md "Placing a fill mark": Text) as `FillMark.Text`.
  'apps/live/lib/pdf-document/usePdfTyping.ts Pdf·Added': {
    values: [...PDF_TYPED_NAMES.map((name) => `Mark.${name}`), 'FillMark.Text'],
  },
  // A redaction mark made (redaction-and-protection.md "Telemetry and observability": `RedactionMark.<Text|Area>`).
  'apps/live/lib/pdf-document/usePdfRedactionTool.ts Pdf·Added': {
    values: ['RedactionMark.Text', 'RedactionMark.Area'],
  },
  // A stamp placed (marks.md "Telemetry and observability": `Stamp.<Standard|Dynamic>`), its category's name read from
  // the stamps' own.
  'apps/live/lib/pdf-document/usePdfStampTool.ts Pdf·Added': {
    values: PDF_STAMP_KINDS.map((kind) => `Stamp.${kind}`),
  },
  // A drawn signature placed (signing.md "Telemetry and observability": `Signature.<Drawn|Typed|Uploaded|Kept>`), the
  // way's name read from the Sign tool's own table.
  'apps/live/lib/pdf-document/usePdfSignTool.ts Pdf·Added': {
    values: ['Drawn', 'Typed', 'Uploaded', 'Kept'].map((way) => `Signature.${way}`),
  },
  // A stamp identity's field kept (marks.md "Telemetry and observability": `StampIdentity.<Field>`), never its words.
  'apps/live/lib/pdf-document/usePdfStampIdentity.ts Pdf·Changed': {
    values: ['Title', 'Organisation', 'Unit', 'Email'].map((field) => `StampIdentity.${field}`),
  },
  // A mark deleted (marks.md "Telemetry and observability": `Mark.<Kind>`), each kind's name read from the marks' own.
  'apps/live/lib/pdf-document/usePdfMarkSelection.ts Pdf·Deleted': {
    values: PDF_MARK_KIND_NAMES.map((name) => `Mark.${name}`),
  },
  // A mark cut (marks.md "Changing a mark": Copy, cut, paste, duplicate), counted as each deleted.
  'apps/live/lib/pdf-document/usePdfMarkClipboard.ts Pdf·Deleted': {
    values: PDF_MARK_KIND_NAMES.map((name) => `Mark.${name}`),
  },
  // A fill mark placed (fields.md "Telemetry and observability": `FillMark.<Name>`), each name read from the marks' own.
  'apps/live/lib/pdf-document/usePdfCertificateSigning.ts Pdf·Added': {
    values: PDF_CERTIFIED_NAMES.map((name) => `Certification.${name}`),
  },
  // Tools > Compare's view opened (document-tools.md "Comparing"), by what this PDF was compared with.
  'apps/live/lib/pdf-document/usePdfCompare.ts Pdf·Opened': {
    values: ['Compare.File', 'Compare.Document', 'Compare.Signed', 'Compare.Version'],
  },
  'apps/live/lib/pdf-document/usePdfFillTool.ts Pdf·Added': {
    values: PDF_FILL_MARK_NAMES.map((name) => `FillMark.${name}`),
  },
  // A field built (building-fields.md "Telemetry and observability": `Field.<Type>`), by the tool's own names.
  'apps/live/lib/pdf-document/usePdfBuiltFieldWrites.ts Pdf·Added': {
    values: PDF_FIELD_TOOL_NAMES.map((name) => `Field.${name}`),
  },
  'apps/live/lib/pdf-document/usePdfLinkTool.tsx Pdf·Added': {
    values: PDF_LINK_TYPES.map((name) => `Link.${name}`),
  },
  'apps/live/lib/pdf-document/usePdfLinkTool.tsx Pdf·Changed': {
    values: [...PDF_LINK_TYPES, 'Moved', 'Resized'].map((name) => `Link.${name}`),
  },
  'apps/live/lib/pdf-document/usePdfShapes.ts Pdf·Added': {
    values: PDF_SHAPE_NAMES.map((name) => `Mark.${name}`),
  },
  // How each open of a PDF document came out (docs/specs/035-pdf-documents/opening.md "Telemetry and observability"),
  // a refusal's name read from `pdfOpenedType`'s own table.
  'apps/live/lib/pdf-document/usePdfDocument.ts Pdf·Opened': {
    values: [
      'Read',
      'PasswordGiven',
      'Repaired',
      ...tokensAfter(PDF_REFUSALS, 'const REFUSED_TYPE', '};').map((name) => `Refused.${name}`),
    ],
  },
  // A text document opened or imported from a file (docs/specs/034-text-documents/files-and-print.md "Opening"), by its
  // extension.
  'apps/live/lib/text-document/open-text-document-file.ts Tab·Imported': {
    values: ['Odt', 'Ott', 'Docx', 'Dotx', 'Docm', 'Txt', 'Md', 'Html', 'Rtf'],
  },
  // A text document downloaded (docs/specs/034-text-documents/files-and-print.md "Downloading"), by its file type.
  'apps/live/components/text-document/TextDocumentTitleRow.tsx Document·Exported': {
    values: [
      'TextDocumentOdt',
      'TextDocumentFodt',
      'TextDocumentDocx',
      'TextDocumentTxt',
      'TextDocumentMd',
      'TextDocumentHtml',
      'TextDocumentEpub',
      'TextDocumentRtf',
    ],
  },
  // The office shell's title row (docs/specs/004-interface-design/office-shell.md "Telemetry"): a menu opened, by its
  // name, the folder picker and the keyboard shortcuts opened, a star toggled, a tool finder result run and a person followed, for the kind that
  // asks for them.
  'apps/live/components/office/OfficeTitleRow.tsx UI·Opened': {
    values: [
      ...['File', 'Edit', 'View', 'Insert', 'Format', 'Tools', 'Extensions', 'Help'].map(
        (menu) => `TextDocumentMenu${menu}`,
      ),
      'TextDocumentMove',
      'TextDocumentShortcuts',
      // The spreadsheet's (docs/specs/029-sheets/surface.md "Menu bar", D127).
      ...['File', 'Edit', 'View', 'Insert', 'Format', 'Data', 'Tools', 'Help'].map(
        (menu) => `SpreadsheetMenu${menu}`,
      ),
      'SpreadsheetMove',
    ],
  },
  // A PDF's comments panel: a filter set or the sort changed (docs/specs/035-pdf-documents/comments.md "Telemetry and
  // observability").
  'apps/live/lib/pdf-document/usePdfCommentFilters.ts Comment·Changed': {
    values: [
      'PdfFilter.Author',
      'PdfFilter.Kind',
      'PdfFilter.Colour',
      'PdfFilter.Pages',
      'PdfSort.Page',
      'PdfSort.Author',
      'PdfSort.Date',
      'PdfSort.Kind',
      'PdfSort.Unread',
      'PdfSort.Colour',
    ],
  },
  // A PDF thread given a state from its menu (docs/specs/035-pdf-documents/comments.md "Telemetry and observability").
  'apps/live/lib/pdf-document/usePdfThreadReplies.ts Comment·Changed': {
    values: ['Accepted', 'Rejected', 'Cancelled', 'Completed', 'None'].map(
      (state) => `PdfState.${state}`,
    ),
  },
  // A mark's look made its tool's from Properties (docs/specs/035-pdf-documents/marks.md "Changing a mark"), by kind.
  'apps/live/lib/pdf-document/usePdfMarkProperties.ts Pdf·Changed': {
    values: [
      'Highlight',
      'Underline',
      'Strikethrough',
      'SquigglyUnderline',
      'Drawing',
      'Line',
      'Arrow',
      'Rectangle',
      'Ellipse',
      'Polygon',
      'Cloud',
      'ConnectedLines',
      'Text',
      'Callout',
      'Note',
    ].map((kind) => `LookDefault.${kind}`),
  },
  // A side panel of an office kind opened (docs/specs/004-interface-design/office-shell.md "Side panels"), by its title.
  'apps/live/lib/office/useOfficePanels.ts UI·Opened': {
    values: [
      'TextDocumentPanelOutline',
      'TextDocumentPanelLineNumbers',
      'TextDocumentPanelWatermark',
      'TextDocumentPanelTableProperties',
      'TextDocumentPanelImageOptions',
      'PdfDocumentPanelThumbnails',
      'PdfDocumentPanelOutline',
      'PdfDocumentPanelEmbeddedFiles',
      'PdfDocumentPanelLayers',
      'PdfDocumentPanelSignatures',
      'PdfDocumentPanelFields',
      'SpreadsheetPanelConditionalFormatRules',
      'SpreadsheetPanelAlternatingColours',
      'SpreadsheetPanelThemes',
      'SpreadsheetPanelChartEditor',
    ],
  },
  // A text document's writing formatted (docs/specs/034-text-documents/text-and-paragraphs.md "Telemetry"), by the
  // names in TEXT_DOCUMENT_FORMAT_TELEMETRY.
  'apps/live/lib/text-document/text-document-format-actions.ts Element·Changed': {
    values: [
      ...['Bold', 'Italic', 'Underline', 'Strikethrough', 'Superscript', 'Subscript', 'SmallCaps'],
      ...['Size', 'Font', 'Lowercase', 'Uppercase', 'TitleCase', 'TextColour', 'Highlight'],
      ...['Paint', 'Clear'],
    ].map((name) => `TextDocumentFormat${name}`),
  },
  // A text document's paragraphs put in a list of a kind or taken out (lists.md "Telemetry").
  'apps/live/lib/text-document/text-document-list-actions.ts Element·Changed': {
    values: ['Bulleted', 'Numbered', 'Checklist'].map((kind) => `TextDocumentList${kind}`),
  },
  // A building block put in a text document, by its name (objects.md "Telemetry").
  'apps/live/lib/text-document/text-document-building-blocks.ts Element·Added': {
    values: [
      'MeetingNotes',
      'EmailDraft',
      'ProductRoadmap',
      'ReviewTracker',
      'ProjectAssets',
      'LaunchTracker',
    ].map((block) => `TextDocumentBuildingBlock${block}`),
  },
  // A text document's table reshaped, by the change's name (tables.md "Telemetry").
  'apps/live/lib/text-document/text-document-table-actions.ts Element·Changed': {
    values: [
      'InsertRow',
      'InsertColumn',
      'DeleteRow',
      'DeleteColumn',
      'Delete',
      'DistributeRows',
      'DistributeColumns',
      'Merge',
      'Unmerge',
      'Sort',
      'PinHeader',
      'MoveRow',
      'MoveColumn',
    ].map((change) => `TextDocumentTable${change}`),
  },
  // Something pasted into a text document, by what was read (text-and-paragraphs.md "Clipboard").
  'apps/live/lib/text-document/text-document-clipboard.ts Element·Changed': {
    values: ['Document', 'Html', 'Markdown', 'Plain'].map((source) => `TextDocumentPaste${source}`),
  },
  // A text document's View switches flipped (editing-surface.md "The ruler", text-and-paragraphs.md "Non-printing
  // characters").
  'apps/live/lib/text-document/useTextDocumentViewToggle.ts UI·Toggled': {
    values: [
      'TextDocumentRuler',
      'TextDocumentNonPrinting',
      'TextDocumentPrintLayout',
      'TextDocumentCompact',
    ],
  },
  // A text document's page setup or orientation changed by their dialogs (page-layout.md "Page setup").
  'apps/live/components/text-document/useTextDocumentPageSetup.tsx Tab·Changed': {
    values: ['TextDocumentPageSetup', 'TextDocumentPageOrientation'],
  },
  // The Fonts dialog of an office kind opened from its font menu, and My fonts changed by its OK
  // (docs/specs/004-interface-design/fonts.md "More fonts").
  'apps/live/components/office/OfficeFontMenu.tsx UI·Opened': { values: ['TextDocumentMoreFonts'] },
  'apps/live/components/office/OfficeFontMenu.tsx UI·Changed': { values: ['TextDocumentMyFonts'] },
  // An office kind's context menu opened (docs/specs/004-interface-design/office-shell.md "Context menus").
  'apps/live/components/office/useOfficeContextMenu.ts UI·Opened': {
    values: ['TextDocumentContextMenu'],
  },
  // An office kind's editing mode changed (docs/specs/034-text-documents/review.md "Editing modes"), typed by its kind.
  'apps/live/lib/office/useOfficeMode.ts UI·Changed': {
    values: ['TextDocumentMode', 'PdfDocumentMode'],
  },
  // File > Open's dialog opened, and a document opened from its list or a file taken from its Upload tab
  // (docs/specs/034-text-documents/files-and-print.md "Opening"), for the kind that shows it.
  'apps/live/components/office/useOfficeOpening.tsx UI·Opened': {
    values: ['TextDocumentOpen'],
  },
  'apps/live/components/office/useOfficeOpening.tsx UI·Used': {
    values: ['TextDocumentOpenLiveDoc', 'TextDocumentOpenUpload'],
  },
  'apps/live/components/office/OfficeTitleRow.tsx UI·Toggled': {
    values: ['TextDocumentStar', 'SpreadsheetStar'],
  },
  'apps/live/components/office/OfficeTitleRow.tsx UI·Used': {
    values: ['TextDocumentToolFinder', 'TextDocumentFollow', 'SpreadsheetToolFinder'],
  },
  'apps/live/components/dialogs/settings/settings-catalogue.ts UI·Toggled': {
    values: PRESENTATION_SETTINGS.toggled,
  },
  'apps/live/components/dialogs/settings/settings-catalogue.ts UI·Changed': {
    values: PRESENTATION_SETTINGS.changed,
  },
  'apps/live/app/document/[id]/useTemplateFlow.ts Template·Used': {
    values: TEMPLATES,
  },
  // A text document made from the template gallery (docs/specs/034-text-documents/starting-and-finding.md).
  'apps/live/app/new/page.tsx Template·Used': {
    values: TEXT_DOCUMENT_TEMPLATES.map((template) => titleCase(template.id)),
  },
  'apps/live/app/explorer/useTimelineFeed.ts Timeline·Selected': { values: TIMELINE_CATEGORIES },
  // A document's History chips (docs/specs/013-workspace/timeline.md §2.10): the same categories.
  'apps/live/components/panels/DocumentHistoryDialog.tsx Timeline·Selected': {
    values: TIMELINE_CATEGORIES,
  },
  // Which Trash (docs/specs/013-workspace/trash.md): lib/trash-groups.ts's
  // telemetryType, the one closed set every site sends.
  'apps/live/hooks/persistence/useTrash.ts Trash·Restored': { values: TRASH_TYPES },
  'apps/live/hooks/persistence/useTrash.ts Trash·Deleted': { values: TRASH_TYPES },
  'apps/live/hooks/persistence/useTrash.ts Trash·Cleared': { values: TRASH_TYPES },
  'apps/live/app/document/[id]/useDocumentTrashed.ts Trash·Restored': { values: TRASH_TYPES },
  // A delete toast's Undo (lib/document-delete-undo.ts DeletedTrash, the same three).
  'apps/live/lib/document-delete-undo.ts Trash·Restored': { values: TRASH_TYPES },
  'apps/live/app/explorer/sidebar/sidebar-telemetry.ts UI·Selected': { values: SIDEBAR_ROWS },
  'apps/live/app/explorer/designs/explorer-design.ts Explorer·Selected': {
    values: EXPLORER_DESIGN_TYPES,
  },
  'apps/live/app/explorer/designs/kit/origin.ts Explorer·Selected': {
    values: EXPLORER_ORIGIN_TYPES,
  },
  // Plan mode (docs/specs/026-plan/plan-mode.md "Telemetry"): an item type, or a set-up part.
  'apps/live/hooks/plan/usePlanSlice.ts Plan·Added': {
    values: PLAN_ITEM_TYPES,
  },
  'apps/live/hooks/plan/usePlanSlice.ts Plan·Deleted': {
    values: PLAN_ITEM_TYPES,
  },
  'apps/live/components/plan/track-board-setup.ts Plan·Changed': { values: PLAN_SETUP_PARTS },
  // A Dashboard tab's layout change names its kind (usePlanTabActions.ts DashboardChange).
  'apps/live/hooks/plan/usePlanTabActions.ts Plan·Changed': {
    values: [
      'DashboardRow',
      'DashboardSlot',
      'DashboardContent',
      'DashboardLook',
      'DashboardCardStyle',
    ],
  },
  // A board or a view maximised from its header, or restored (maximised-plan.ts MaximisedKind).
  'apps/live/hooks/plan/maximised-plan.ts Plan·Toggled': {
    values: [
      'BoardMaximised',
      'ViewMaximised',
      'SheetMaximised',
      'BoardRestored',
      'ViewRestored',
      'SheetRestored',
    ],
  },
  // A form started names its starter, a question added its type (docs/specs/030-forms/forms.md "Telemetry").
  'apps/live/hooks/forms/useFormActions.ts Form·Created': {
    values: FORM_STARTERS.map((s) => s.telemetry),
  },
  'apps/live/components/forms/builder/FormAddBar.tsx Form·Added': {
    values: Object.values(QUESTION_TYPE_TELEMETRY),
  },
  // Not Taking Responses pressed names its reason (apps/live/components/forms/form-not-taking.ts FORM_NOT_TAKING).
  'apps/live/components/forms/FormNotTakingWarning.tsx Form·Opened': {
    values: [
      'NotTakingSuspended',
      'NotTakingPaused',
      'NotTakingSwitchedOff',
      'NotTakingClosesAt',
      'NotTakingLimit',
      'NotTakingFull',
    ],
  },
  // A Sheet change names its kind (api-schema SHEET_CHANGE_KINDS); a formula's first use of a function, its name.
  'apps/live/components/sheets/sheet-controller.tsx Sheet·Changed': {
    values: [...SHEET_CHANGE_KINDS],
  },
  // A chart Insert › Chart makes, by its type's label (@livedoc/document CHART_TYPE_LABELS; charts.md "Telemetry").
  'apps/live/components/spreadsheet/charts/useSpreadsheetCharts.ts Spreadsheet·Added': {
    values: ['Column', 'Bar', 'Line', 'Area', 'Scatter', 'Pie', 'Doughnut'],
  },
  // A Sheet set up from Setup Sheet names how it started (SheetSetup.tsx TELEMETRY).
  'apps/live/components/sheets/SheetSetup.tsx Sheet·Created': {
    values: [
      'Blank',
      'Budget',
      'Tracker',
      'Timesheet',
      'Contacts',
      'Invoice',
      'ExpenseReport',
      'SalesPipeline',
      'Inventory',
      'ThreatRegister',
      'DriverModel',
      'ValueStream',
      'GuestList',
      'GradeBook',
      'HabitTracker',
      'LoanCalculator',
      'Csv',
    ],
  },
  'apps/live/components/sheets/useSheetActions.ts Sheet·Used': {
    values: FUNCTION_NAMES,
  },
  // An item opened: `Item` from a board or a list, or how the item panel moved to it (item-trail.ts ItemOpenVia).
  'apps/live/hooks/plan/usePlanSlice.ts Plan·Opened': {
    values: ['Item', 'Parent', 'ChildCard', 'Breadcrumb'],
  },
  // Default folders (docs/specs/013-workspace/default-folders.md "Telemetry"): one value per key.
  'apps/live/lib/placement-defaults/placement-defaults-store.ts Folder·Changed': {
    values: DEFAULT_FOLDER_TYPES,
  },
  'apps/live/lib/placement-defaults/placement-defaults-store.ts Folder·Cleared': {
    values: DEFAULT_FOLDER_TYPES,
  },
  'apps/live/app/explorer/lens/lens-telemetry.ts Explorer·Selected': { values: LENS_FACETS },
  'apps/live/app/explorer/useExplorerSelection.ts Explorer·Selected': { values: SELECTION_VIAS },
  // A spreadsheet file's format, as File › Open counts it and File › Download names it (files-and-print.md).
  'apps/live/components/spreadsheet/SpreadsheetTitleRow.tsx Spreadsheet·Imported': {
    values: SPREADSHEET_FILE_FORMATS,
  },
  'apps/live/components/spreadsheet/SpreadsheetTitleRow.tsx Spreadsheet·Exported': {
    values: SPREADSHEET_FILE_FORMATS,
  },
  // File › Import: the file's format and where it went (files-and-print.md "Import").
  'apps/live/components/spreadsheet/import/useSpreadsheetImport.tsx Spreadsheet·Imported': {
    values: [...SPREADSHEET_FILE_FORMATS, ...IMPORT_LOCATIONS],
  },
  // A dropped spreadsheet's format, as File > Open counts it (docs/specs/013-workspace/explorer-file-drop.md).
  'apps/live/lib/explorer-file-drop/open-dropped-file.ts Spreadsheet·Imported': {
    values: ['Ods', 'Fods', 'Xlsx', 'Csv', 'Tsv'],
  },
  // The Google Drive mirror (docs/specs/022-drive-mirror/drive-mirror.md, "Telemetry"):
  // the inbound change types and the Open with outcomes, read from their unions.
  'apps/live/lib/drive/browser-engine.ts Drive·Applied': { values: DRIVE_INBOUND_TYPES },
  'apps/live/components/drive/DriveOpen.tsx Drive·Opened': { values: DRIVE_OPEN_WITH_TYPES },
  'apps/live/lib/new-document/write-new-document.ts Theme·Changed': {
    values: THEMES,
  },
  'apps/live/lib/new-document/write-new-document.ts Template·Used': {
    values: TEMPLATES,
  },
  // The landing funnel (docs/specs/019-marketing/landing-funnel.md): the CTA a /new visit came from.
  'apps/live/app/new/useCtaAttribution.ts Cta·Opened': { values: ALL_CTA_SOURCES },
  'apps/live/app/new/useCtaAttribution.ts Cta·Created': { values: ALL_CTA_SOURCES },
  'apps/live/components/dialogs/SettingsDialog.tsx UI·Opened': {
    values: SETTINGS_CATEGORY_IDS.map((id) => `Settings${titleCase(id)}`),
  },
  'apps/live/components/dialogs/ShareCopyMenu.tsx UI·Copied': {
    values: ['EmbedCode', 'LiveImage'],
  },
  'apps/live/components/notes/useNoteRichTextSession.ts Note·Used': {
    values: RICH_TEXT_COMMANDS,
  },
  'apps/live/components/palette/PaletteCategoryBrowser.tsx UI·Searched': {
    values: ['IconSearch', 'TechSearch', 'StickerSearch'],
  },
  'apps/live/components/palette/PaletteCategoryBrowser.tsx UI·Opened': {
    values: ['IconGroup', 'TechGroup', 'StickerGroup'],
  },
  'apps/live/components/panels/inbox/InboxPane.tsx Activity·Changed': {
    values: INBOX_FILTER_TYPES,
  },
  'apps/live/components/panels/inbox/InboxReader.tsx Activity·Selected': {
    values: INBOX_ROW_KINDS,
  },
  'apps/live/components/panels/SearchPanel.tsx UI·Opened': { values: SLUGS },
  'apps/live/components/panels/SearchPanel.tsx Search·Selected': {
    values: ['Document', 'Shared', 'Folder', 'Team', 'Tab', 'Element', 'Palette', 'Command'],
  },
  'apps/live/components/panels/useTeamPaneActions.ts Team·Removed': {
    values: ['Invite', 'Member', 'Self'],
  },
  'apps/live/hooks/ui/useImageSearch.ts Error·Warning': {
    values: IMAGE_SEARCH_WARNINGS,
  },
  'apps/live/components/primitives/AreaErrorBoundary.tsx Error·Client': {
    values: ERROR_AREAS.flatMap((area) => ERROR_NAMES.map((name) => `Render.${area}.${name}`)),
  },
  'apps/live/components/primitives/HelpArticleLink.tsx UI·Opened': {
    values: SLUGS,
  },
  // Load recovery (docs/specs/007-editor/load-recovery.md): the watchdog's warnings, and a throw in
  // the load named by its error.
  'apps/live/app/document/[id]/useIdentityBootstrap.ts Error·Warning': {
    values: [
      'DocumentLoad.TimedOut.Identity',
      'DocumentLoad.TimedOut.Participant',
      'DocumentLoad.TimedOut.Document',
      'DocumentLoad.TimedOut.Share',
      'DocumentLoad.TimedOut.FirstTab',
      'DocumentLoad.AutoReload',
      'DocumentLoad.Late',
    ],
  },
  // The Copy document dialog counts each kind it copies (useOfficeCopy.tsx COPY_KIND).
  'apps/live/app/document/[id]/useOfficeCopy.tsx Document·Duplicated': {
    values: ['TextDocument', 'Spreadsheet', 'PdfDocument'],
  },
  'apps/live/app/document/[id]/useIdentityBootstrap.ts Error·Client': {
    values: ERROR_NAMES.map((name) => `DocumentLoad.${name}`),
  },
  'apps/live/components/providers/ErrorTelemetryBoot.tsx Error·Warning': {
    values: ['OfflineStore.Unavailable', 'SessionToken.TimedOut'],
  },
  'apps/live/components/providers/ErrorTelemetryBoot.tsx Error·Api': {
    values: API_ERRORS,
    open: API_ERROR_WHY,
  },
  'apps/live/components/tour/PlanTourHost.tsx UI·View': { values: PLAN_TOUR_STEP_SOURCE },
  'apps/live/components/tour/WorkshopTourHost.tsx UI·View': {
    values: WORKSHOP_TOUR_STEP_SOURCE,
  },
  'apps/live/components/tour/DrawTourHost.tsx UI·View': { values: DRAW_TOUR_STEP_SOURCE },
  'apps/live/components/tour/FormTourHost.tsx UI·View': { values: FORM_TOUR_STEP_SOURCE },
  'apps/live/components/tour/SpreadsheetTourHost.tsx UI·View': {
    values: SPREADSHEET_TOUR_STEP_SOURCE,
  },
  'apps/live/components/tour/ElementTourHost.tsx UI·View': { values: ELEMENT_TOUR_STEP_SOURCE },
  'apps/live/components/tour/ElementTourHost.tsx UI·Started': { values: ELEMENT_TOUR_TOKENS },
  'apps/live/components/tour/ElementTourHost.tsx UI·Ended': {
    values: ELEMENT_TOUR_TOKENS.flatMap((t) => [`${t}Completed`, `${t}Skipped`]),
  },
  'apps/live/components/tour/ElementTourHost.tsx UI·Opened': {
    values: ELEMENT_TOUR_TOKENS.map((t) => `${t}Offer`),
  },
  'apps/live/components/tour/AvatarTourHost.tsx UI·View': { values: AVATAR_TOUR_STEP_SOURCE },
  'apps/live/components/tour/TourHost.tsx UI·View': { values: TOUR_STEP_SOURCE },
  'apps/live/hooks/canvas/commit-freehand.ts Element·Added': {
    values: ELEMENT_KINDS,
  },
  'apps/live/hooks/editor/useDebouncedCanvasTelemetry.ts Canvas·Changed': {
    values: Object.keys(CANVAS_CONTROLS),
  },
  'apps/live/hooks/editor/usePhotoDraft.ts AI·Used': { values: PHOTO_DETECTORS },
  'apps/live/hooks/canvas/useShapeDrawing.ts Element·Added': {
    values: ELEMENT_KINDS,
  },
  'apps/live/hooks/editor/useTabCanvas.ts Tab·Aligned': {
    values: ['Smart', 'FlowchartDown', 'FlowchartRight', 'Tree', 'Mindmap'],
  },
  'apps/live/hooks/editor/useTabCanvas.ts Canvas·Changed': {
    values: BACKGROUND_PATTERNS,
  },
  'apps/live/hooks/editor/useTabTheme.ts Theme·Changed': { values: THEMES },
  'apps/live/hooks/canvas/useStylePreview.ts Element·Changed': {
    // The types the element menu's generic style ops pass through it (apps/live/lib/element-style-ops.ts): the
    // accent edge, card slots and chip looks.
    values: [
      'AccentEdge',
      'CardSlots',
      'ChipLook',
      'ChipDetach',
      'BoundaryStyle',
      'BoundaryMeta',
      'PyramidVariant',
      'HubSpokes',
      'PointerDetach',
      'StackDirection',
      'StackColumns',
      'StackGap',
      'StackPadding',
      'StackAlign',
      'SequenceNumbered',
      'SequenceAnim',
      'ConceptAnim',
    ],
  },
  // The Sequence dialog's writes (apps/live/hooks/canvas/useSequenceSetters.ts): which part of it changed.
  'apps/live/hooks/canvas/useSequenceSetters.ts Element·Changed': {
    values: ['SequenceParticipants', 'SequenceMessages', 'SequenceText'],
  },
  // The element menu's whole-tab writes (apps/live/lib/element-style-ops.ts `commitTab`).
  'apps/live/components/palette/EditorContextMenuHost.tsx Element·Changed': {
    values: ['RenumberSteps', 'StepSequence'],
  },
  'apps/live/hooks/canvas/useTextStyleSetters.ts Element·Toggled': {
    values: ['Bold', 'Italic', 'Underline', 'Strikethrough'],
  },
  'apps/live/hooks/canvas/useWhiteboard.ts Draw·Selected': {
    values: ['Main', 'Second', 'Third'],
  },
  'apps/live/hooks/canvas/useWebComponentSetters.ts Element·Changed': {
    values: ELEMENT_KINDS,
  },
  'apps/live/hooks/ui/useAppearance.ts UI·Toggled': { values: APPEARANCE_LABELS },
  // A new link's level (LEVEL_TELEMETRY_TYPE) and its expiry, the file's two computed sites.
  'apps/live/hooks/persistence/useShareLinks.ts Document·Shared': {
    values: [
      ...Object.values(LEVEL_TELEMETRY_TYPE),
      'ExpiryWeek',
      'ExpiryMonth',
      'ExpirySixMonths',
    ],
  },
  'apps/live/lib/element-telemetry.ts Element·Duplicated': { values: [null, 'ShiftDrag'] },
  'apps/live/lib/element-telemetry.ts Element·Added': { values: ELEMENT_KINDS },
  // Timings (docs/specs/017-telemetry/timing-telemetry.md): every editor timing and every app's Web
  // Vitals go through the one reportTiming, so this one site sends every metric in every bucket.
  'packages/telemetry-client/src/timing.ts Timing·Measured': { values: ALL_TIMING_TYPES },
};
