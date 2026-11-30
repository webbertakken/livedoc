// The palette per editor mode (docs/specs/007-editor/editor-modes.md "The palette per mode"): which
// categories each mode's palette offers, in order, what each is called there, and which tiles it
// holds. A category's identity (its glyph, and the label, blurb and band it wears by default)
// lives in PALETTE_CATEGORIES; a tile's identity in PALETTE_TILES. A layout only arranges them,
// so the same tile can sit in different categories in different modes, and a category can be
// renamed or re-filled for one mode without touching another.
//
// An entry with no `tiles` holds its category's own tiles (tilesForCategory), so a layout spells
// out only where a mode differs. The catalogue categories (My shapes, Icons, Stickers, Tech) are
// bodies with their own content and take no tile list. Every mode lands on its own Popular, a
// fixed pick of twelve tiles from across its categories.
import type { EditorMode } from '@livedoc/document';
import { PALETTE_CATEGORIES } from './palette-categories';
import { tileById, tilesForCategory, type PaletteTileDef } from './palette-tile-defs';
import { openerById } from './palette-openers';

type PaletteLayoutEntry = {
  // A PALETTE_CATEGORIES id: the glyph, and the default label, blurb and band.
  id: string;
  label?: string;
  description?: string;
  band?: number;
  // The tiles, in order, by tile id (or opener id, palette-openers). `DIVIDE` between two puts a fixed divider there
  // for this layout alone (a tile's own `dividerAfter` follows it everywhere). Absent = the category's own tiles.
  tiles?: readonly string[];
  // Offered only on an event-storming board.
  boardOnly?: true;
};

// A layout's own fixed divider, between the tiles either side of it (docs/specs/007-editor/toolbar-layout.md "Fixed
// dividers").
export const DIVIDE = '|';

type PaletteLayout = {
  // The category the palette opens on (an event-storming board opens on its notation instead).
  landing: string;
  categories: readonly PaletteLayoutEntry[];
};

// The categories whose body is its own content rather than a list of tiles.
export const CATALOGUE_CATEGORIES: ReadonlySet<string> = new Set([
  'my-shapes',
  'icons',
  'stickers',
  'technology',
]);

// Media's embed providers (the Embed group).
const EMBED_TILES = [
  'media:embed-youtube',
  'media:embed-vimeo',
  'media:embed-loom',
  'media:embed-figma',
  'media:embed-gdocs',
  'media:embed-website',
];

// Write's own tiles and the Callout (a headed note), Code and the Checklist, then the Comment panel and the Action
// card as their own group: comments and assigned actions belong to every mode, so Structured keeps them though their
// Collaborate category is Workshop's.
const WRITE_WITH_COMMENTS = [
  ...tilesForCategory('write').map((t) => t.id),
  'components:callout',
  'tools:code-block',
  'tools:checklist',
  DIVIDE,
  'collab:comment-pin',
  'collab:action-card',
];

// Diagram's Build as two categories (docs/specs/010-palette/build-category.md "In Diagram: Diagrams and Layout").
// Diagrams: the structures that grow as you type, the Entity (a class or table, a data model's node) last; it was
// Popular's alone, and the category bar has no Popular.
const DIAGRAM_DIAGRAMS = [
  'tools:mind-node',
  'tools:org-chart',
  'tools:flowchart',
  'tools:sequence',
  'tools:table',
  'tools:entity',
];

// Layout (Diagram and Workshop): the containers a diagram or a board is arranged in, then the parts that label
// it, the Card, Badge and Step number borrowed from Components.
const LAYOUT_TILES = [
  'tools:lane',
  'tools:frame',
  'tools:stack',
  'tools:boundary',
  DIVIDE,
  'tools:diagram-key',
  'components:card',
  'components:badge',
  'components:step',
];

// The concept graphics, then the Sankey (Structured's Concepts).
const CONCEPTS_WITH_SANKEY = [...tilesForCategory('concepts').map((t) => t.id), 'tools:sankey'];

// Image and Avatar, then the Embed group and the Tab Window (docs/specs/009-elements/tab-window.md).
const MEDIA_TILES = ['tools:image', 'tools:avatar', DIVIDE, ...EMBED_TILES, 'media:tab-window'];

// Structured mode: Popular, then every category but the session kit (Stickers, Collaborate: the Workshop control's,
// docs/specs/012-collaboration/workshop-mode.md); Data, the charts and meters, after Media.
const DIAGRAM: PaletteLayout = {
  landing: 'popular',
  categories: [
    {
      // The twelve a diagram is most often built from: the basic shapes, words, an arrow and a frame, the
      // structures (a mind node, a flowchart node, a Sankey, a table), the AWS marks (an opener, palette-openers) and
      // the entity.
      id: 'popular',
      tiles: [
        'shapes:square',
        'shapes:circle',
        'shapes:diamond',
        'tools:text',
        'tools:arrow',
        'tools:frame',
        'tools:mind-node',
        'tools:flowchart',
        'tools:sankey',
        'tools:table',
        'open:technology/aws',
        'tools:entity',
      ],
    },
    { id: 'shapes' },
    { id: 'my-shapes' },
    // Comments and assigned actions belong to every mode, so their two Collaborate tiles stay here.
    { id: 'write', tiles: WRITE_WITH_COMMENTS },
    { id: 'draw' },
    // Build as Diagrams and Layout, with the diagram-building elements from Components (docs/specs/009-elements/card.md
    // and its siblings).
    { id: 'diagrams', tiles: DIAGRAM_DIAGRAMS },
    // Concept graphics (docs/specs/009-elements/concept-graphics.md), and the Sankey: a flow drawn as wide as what it
    // carries explains an idea the way a funnel or a cycle does, so it sits with them rather than with the builders.
    { id: 'concepts', tiles: CONCEPTS_WITH_SANKEY },
    // Layout after Concepts: what is built, then the ideas laid out beside it, then what it is all arranged in.
    { id: 'layout', tiles: LAYOUT_TILES },
    { id: 'event-storming', boardOnly: true },
    { id: 'icons' },
    { id: 'technology' },
    { id: 'media', tiles: MEDIA_TILES },
    { id: 'data' },
  ],
};

// The Workshop control's session kit (docs/specs/012-collaboration/workshop-mode.md "The palette"): the six
// Collaborate categories, in the room-first order, as a Collaborate band before the layout's Icons, and Stickers right
// after Icons where the layout has none. Popular and everything else the mode offers stay as they are.
export const WORKSHOP_KIT_CATEGORIES = [
  'collab-ask',
  'collab-tools',
  'collab-record',
  'collab-react',
  'collab-mode',
  'collab-navigate',
] as const;

const withKit = new WeakMap<PaletteLayout, PaletteLayout>();

/** `layout` with the session kit added (WORKSHOP_KIT_CATEGORIES, and Stickers), each category once. */
export function withWorkshopKit(layout: PaletteLayout): PaletteLayout {
  const known = withKit.get(layout);
  if (known) return known;
  const has = new Set(layout.categories.map((e) => e.id));
  const kit: PaletteLayoutEntry[] = WORKSHOP_KIT_CATEGORIES.filter((id) => !has.has(id)).map(
    (id) => ({
      id,
    }),
  );
  const stickers: PaletteLayoutEntry[] = has.has('stickers') ? [] : [{ id: 'stickers' }];
  const at = layout.categories.findIndex((e) => e.id === 'icons');
  const categories =
    at < 0
      ? [...layout.categories, ...kit, ...stickers]
      : [
          ...layout.categories.slice(0, at),
          ...kit,
          layout.categories[at]!,
          ...stickers,
          ...layout.categories.slice(at + 1),
        ];
  const out = { ...layout, categories };
  withKit.set(layout, out);
  return out;
}

// Plan mode (docs/specs/026-plan/plan-mode.md "The palette"): cards, boards and their widgets first, then the
// plan views that read every card (docs/specs/026-plan/plan-views.md), then the few other elements a team
// plans beside its boards, borrowed from Write, Media and Behaviours; nothing that organises a diagram.
const PLAN: PaletteLayout = {
  // Opening on Cards: a Plan tab is worked by its boards, so the drawing and decorating categories, and a
  // Popular drawn from them, stay with the other modes.
  landing: 'plan-cards',
  categories: [
    { id: 'plan-cards' },
    { id: 'plan-boards' },
    { id: 'plan-metrics' },
    { id: 'plan-visualisations' },
    { id: 'plan-sheets' },
    { id: 'plan-content', tiles: ['tools:sticky', 'tools:text', 'tools:image', 'tools:page'] },
    {
      id: 'plan-tools',
      tiles: [
        'collab:temperature',
        'collab:estimate',
        'collab:idea-box',
        'tools:picker',
        'tools:session-timer',
        'tools:session-stopwatch',
      ],
    },
  ],
};

// The web blocks and the device frames (docs/specs/007-editor/editor-modes.md "The palette per mode"): in no category
// of any layout, found by Search alone; a stored one is drawn as ever.
export const SEARCH_ONLY_TILES: readonly string[] = [
  'components:hero',
  'components:header',
  'components:banner',
  'components:stat',
  'components:process',
  'devices:browser',
  'devices:monitor',
  'devices:laptop',
  'devices:phone',
  'devices:tablet',
  'devices:foldable',
  'devices:smartwatch',
];

export const PALETTE_LAYOUTS = {
  diagram: DIAGRAM,
  plan: PLAN,
} as const;

/** The layout a mode's palette shows, with the session kit while the Workshop control is on (never on a Plan tab).
 *  Sketch mode shows its own tools, so it borrows Structured's. */
function paletteLayoutFor(mode: EditorMode, workshop = false): PaletteLayout {
  const layout = mode === 'draw' ? DIAGRAM : PALETTE_LAYOUTS[mode];
  return workshop && mode !== 'plan' ? withWorkshopKit(layout) : layout;
}

export type ResolvedPaletteCategory = (typeof PALETTE_CATEGORIES)[number] & {
  // The tiles it holds, in order; null for a catalogue category, whose body is its own.
  tiles: PaletteTileDef[] | null;
};

const IDENTITY = new Map(PALETTE_CATEGORIES.map((c) => [c.id, c]));

// The listed tiles and openers; a DIVIDE marks the tile before it as ending a group, in this list only.
function resolveTiles(ids: readonly string[]): PaletteTileDef[] {
  const out: PaletteTileDef[] = [];
  for (const id of ids) {
    if (id === DIVIDE) {
      const last = out.at(-1);
      if (last) out[out.length - 1] = { ...last, dividerAfter: true };
      continue;
    }
    const def = tileById(id) ?? openerById(id);
    if (def) out.push(def);
  }
  // A tile that ends a group where its category lists it (the Tab Window) ends none as a layout's last.
  const last = out.at(-1);
  if (last?.dividerAfter) {
    const { dividerAfter: _ends, ...rest } = last;
    out[out.length - 1] = rest;
  }
  return out;
}

function resolve(entry: PaletteLayoutEntry): ResolvedPaletteCategory {
  const identity = IDENTITY.get(entry.id);
  if (!identity) throw new Error(`palette layout names an unknown category: ${entry.id}`);
  const tiles = CATALOGUE_CATEGORIES.has(entry.id)
    ? null
    : entry.tiles
      ? resolveTiles(entry.tiles)
      : tilesForCategory(entry.id);
  return {
    ...identity,
    ...(entry.label ? { label: entry.label } : null),
    ...(entry.description ? { description: entry.description } : null),
    ...(entry.band !== undefined ? { group: entry.band } : null),
    tiles,
  };
}

/** The categories a mode's palette offers, in order, with their tiles. A board-only category is
 *  left out unless the tab is an event-storming board; the Workshop control adds the session kit (`workshop`). */
export function paletteCategoriesFor(
  mode: EditorMode,
  { esBoard = false, workshop = false }: { esBoard?: boolean; workshop?: boolean } = {},
): ResolvedPaletteCategory[] {
  return paletteLayoutFor(mode, workshop)
    .categories.filter((e) => esBoard || !e.boardOnly)
    .map(resolve);
}

/**
 * The palette while a Plan board covers the canvas (maximised, or filling its tab: docs/specs/026-plan/plan-board.md
 * "Maximised board"): only Plan's Cards, whatever the mode, since a card is the one thing that lands on the board.
 * The category the person had stays chosen underneath and comes back when the board is restored.
 */
export const COVERED_PALETTE_CATEGORY = 'plan-cards';
export function coveredPaletteCategories(): ResolvedPaletteCategory[] {
  return paletteCategoriesFor('plan').filter((c) => c.id === COVERED_PALETTE_CATEGORY);
}

// A Dashboard tab's palette (docs/specs/026-plan/plan-tabs.md "Dashboard tab"): what a slot takes. Popular first, the
// handful a dashboard is most often built from; then Layout's rows and slot, the boards, Sheets, metrics and
// visualisations, and the sticky, which makes a note.
const DASHBOARD: PaletteLayout = {
  landing: 'popular',
  categories: [
    {
      id: 'popular',
      description:
        'What a dashboard is most often built from: rows, a board, a sheet, metrics and charts.',
      tiles: [
        'dashboard:row-metrics',
        'dashboard:row-charts',
        'dashboard:slot',
        'dashboard:card-title',
        'plan:board-kanban',
        'plan:sheet',
        'plan:view-metric-progress',
        'plan:view-metric-count',
        'plan:view-metric-due',
        'plan:view-workload',
        'plan:view-gantt',
        'plan:view-calendar',
        'tools:sticky',
      ],
    },
    { id: 'dashboard-layout' },
    // Filled from the document's tabs (usePaletteCatalogue), dropped while it has none.
    { id: 'dashboard-tabs', tiles: [] },
    { id: 'plan-boards' },
    { id: 'plan-metrics' },
    { id: 'plan-visualisations' },
    // Each band's categories together, so the dropdown names each band once.
    { id: 'plan-sheets' },
    // What is written on the page itself: a note and a section's Title.
    {
      id: 'plan-content',
      label: 'Utilities',
      tiles: [
        'tools:sticky',
        'dashboard:card-title',
        'dashboard:card-status',
        'dashboard:card-checklist',
        'dashboard:card-key-date',
        'dashboard:card-links',
      ],
    },
  ],
};

export function dashboardPaletteCategories(): ResolvedPaletteCategory[] {
  return DASHBOARD.categories.map(resolve);
}
export const DASHBOARD_PALETTE_LANDING = DASHBOARD.landing;

/** Whether a mode's palette offers category `id` (on an ordinary tab), the Workshop control's kit included while on. */
export function paletteCategoryOffered(mode: EditorMode, id: string, workshop = false): boolean {
  return paletteLayoutFor(mode, workshop).categories.some((e) => e.id === id && !e.boardOnly);
}

// Plan's landing while its tab has no board (docs/specs/026-plan/plan-mode.md "The palette"): a card lands on a
// board, so a tab without one opens on Boards.
const PLAN_NO_BOARD_LANDING = 'plan-boards';

/**
 * The category the palette opens on: an event-storming board's notation, or the mode's own (Plan's Boards while
 * the tab has no board).
 */
export function paletteLandingCategory(
  mode: EditorMode,
  esBoard: boolean,
  hasPlanBoard = true,
): string {
  if (esBoard) return 'event-storming';
  if (mode === 'plan' && !hasPlanBoard) return PLAN_NO_BOARD_LANDING;
  return paletteLayoutFor(mode).landing;
}

// A Participant's palette (docs/specs/013-workspace/share-roles.md "What a Participant changes"): one category,
// Participate, holding only what it may add, as the full palette's own tiles. On an Event Storming board that is the
// notation's coloured notes; elsewhere the Sticky and Text tiles (whatever a mode's Popular holds); then the Image
// tile. Mind-map branches grow from a node (Tab, Enter), not from a tile.
const PARTICIPANT_TILES = ['tools:sticky', 'tools:text'] as const;
const PARTICIPANT_IMAGE_TILE = 'tools:image';

export function participantTiles(mode: EditorMode, esBoard: boolean): PaletteTileDef[] {
  const landing = paletteLandingCategory(mode, esBoard);
  const category = paletteCategoriesFor(mode, { esBoard }).find((c) => c.id === landing);
  const notation = esBoard ? (category?.tiles ?? []).filter((t) => t.action.type === 'sticky') : [];
  const base =
    notation.length > 0
      ? notation
      : PARTICIPANT_TILES.map(tileById).filter((t): t is PaletteTileDef => t !== undefined);
  const image = tileById(PARTICIPANT_IMAGE_TILE);
  return image ? [...base, image] : base;
}

export function participantPaletteCategories(
  mode: EditorMode,
  esBoard: boolean,
): ResolvedPaletteCategory[] {
  const identity = IDENTITY.get('participate')!;
  return [{ ...identity, tiles: participantTiles(mode, esBoard) }];
}

// The selection modes a Participant has: look, point and walk around, never an Editor's tools (Eraser, Format
// Painter, Slide Deck).
export const PARTICIPANT_CANVAS_TOOLS: readonly string[] = [
  'select',
  'pan',
  'laser',
  'spotlight',
  // Avatar is listed by the picker only while in force (canvas-tool-options), for every role alike.
  'avatar',
  'isometric',
  'zen',
];
