// An office kind's menus as data (docs/specs/004-interface-design/office-shell.md "Menus as data"): the kind declares
// them once; the shell draws them, lists them in the tool finder, and hides what the session's level may not see.
// What an item does is bound by its id at run time, never drawn by hand.
import type { ReactNode } from 'react';
import { levelAtLeast, type AccessLevel } from '@livedoc/api-schema';
import type { GridSize } from './size-grid';
import { OFFICE_HELP_ITEMS } from './office-help-pages';

export type OfficeItemStatus = 'built' | 'comingSoon';

export type OfficeItem = {
  kind: 'item';
  id: string;
  label: string;
  // The least share level that sees it.
  level: AccessLevel;
  status: OfficeItemStatus;
  // Its row in the kind's shortcut registry.
  shortcut?: string;
  // The part of its row's keys that names this item, for a row of several (`[1-6]`: '3' for Heading 3).
  shortcutArg?: string;
  // Other words the tool finder knows it by.
  keywords?: readonly string[];
  // An on/off item, or one of a set: drawn with a check.
  checkable?: 'checkbox' | 'radio';
  // A CSS font-family its label is drawn in (a font menu draws each family in its face).
  face?: string;
  // Its label drawn in a look of its own as well (a style menu draws each style at its size, weight and slant).
  faceStyle?: Readonly<{ fontSize?: string; fontWeight?: number; fontStyle?: 'italic' | 'normal' }>;
  // A word on its state, drawn muted where a shortcut would be and read with it (a font that could not load).
  note?: string;
  // In a context menu, drawn only while its binding can run (office-shell.md "Context menus", contextual item).
  contextual?: true;
  // Drawn as a size grid of at most this size (office-shell.md "Menus as data", Insert > Table's); its binding's
  // `runSized` takes the size chosen.
  sizeGrid?: GridSize;
  // Copies the document out (docs/specs/013-workspace/copy-out.md): Download, Print, Make a copy, Copy. Not drawn and
  // not bound while the session may not copy out.
  copyOut?: true;
  // Not offered by the tool finder: a second place of an item it finds elsewhere (a function under All).
  unlisted?: true;
};

export type OfficeSubmenu = {
  kind: 'submenu';
  id: string;
  label: string;
  entries: readonly OfficeEntry[];
  // A choice with a submenu (office-shell.md "Toolbar"): the action a press on its row runs, its check read from it.
  run?: string;
  checkable?: 'radio';
  // Its label drawn in a look of its own, as an item's.
  faceStyle?: OfficeItem['faceStyle'];
  // Every entry in it copies the document out (Download's formats), as an item's mark.
  copyOut?: true;
};

export type OfficeEntry = OfficeItem | OfficeSubmenu | { kind: 'separator' };

export type OfficeMenu = {
  id: string;
  label: string;
  entries: readonly OfficeEntry[];
};

export type OfficeCatalogue = readonly OfficeMenu[];

// What an item does, bound by id: `checked` for a checkable item, `disabled` when it cannot run now, `label` for what
// it does now where that changes (Add or Remove space before a paragraph), `double` for what a toggle's double press
// runs in place of its second press (the paint roller held).
export type OfficeAction = {
  run: () => void;
  double?: () => void;
  checked?: boolean;
  disabled?: boolean;
  // Why a dimmed item is dimmed: a short note in its row, and the hint saying where it runs (office-shell.md "Modes").
  note?: string;
  hint?: string;
  label?: string;
  // A size grid's choice: the size pointed at or keyed.
  runSized?: (size: GridSize) => void;
  // A small picture drawn before its label (Insert > Table of contents' looks), hidden from screen readers.
  picture?: ReactNode;
};
export type OfficeActions = Readonly<Record<string, OfficeAction | undefined>>;

// An item with the menus it sits in ("Format", "Text").
export type FoundItem = { item: OfficeItem; path: readonly string[] };

// Whether a filtered list kept every entry as it was: then the original stands (a submenu trimmed is a new entry).
const unchanged = (kept: readonly OfficeEntry[], all: readonly OfficeEntry[]) =>
  kept.length === all.length && kept.every((e, i) => e === all[i]);

// Shown: at or below the session's level, and, once built, bound for this session (the binding is its permission).
type Shown = (item: OfficeItem) => boolean;

function visibleEntries(
  entries: readonly OfficeEntry[],
  shown: Shown,
  copyOut: boolean,
): OfficeEntry[] {
  const kept: OfficeEntry[] = [];
  for (const entry of entries) {
    if (entry.kind !== 'separator' && entry.copyOut && !copyOut) continue;
    if (entry.kind === 'item') {
      if (shown(entry)) kept.push(entry);
    } else if (entry.kind === 'submenu') {
      const inner = visibleEntries(entry.entries, shown, copyOut);
      if (inner.length > 0)
        kept.push(unchanged(inner, entry.entries) ? entry : { ...entry, entries: inner });
    } else if (kept.length > 0 && kept[kept.length - 1]!.kind !== 'separator') {
      kept.push(entry);
    }
  }
  while (kept.length > 0 && kept[kept.length - 1]!.kind === 'separator') kept.pop();
  return kept;
}

// What the session sees. Without `actions` the level alone decides (a list of every item a level could reach).
// `copyOut` false leaves out every entry that copies the document out (docs/specs/013-workspace/copy-out.md).
export function visibleMenus(
  catalogue: OfficeCatalogue,
  level: AccessLevel,
  actions?: OfficeActions,
  copyOut = true,
): OfficeMenu[] {
  const shown: Shown = (item) =>
    levelAtLeast(level, item.level) &&
    (!actions || item.status === 'comingSoon' || actions[item.id] !== undefined);
  return catalogue.flatMap((menu) => {
    const entries = visibleEntries(menu.entries, shown, copyOut);
    if (entries.length === 0) return [];
    return [unchanged(entries, menu.entries) ? menu : { ...menu, entries }];
  });
}

function itemsOf(entries: readonly OfficeEntry[], path: readonly string[]): FoundItem[] {
  return entries.flatMap((entry) => {
    if (entry.kind === 'item') return [{ item: entry, path }];
    if (entry.kind === 'submenu') return itemsOf(entry.entries, [...path, entry.label]);
    return [];
  });
}

/**
 * A context menu's entries as it opens: a contextual item only while its binding can run, a submenu only while it
 * holds an entry, no separator left astray.
 */
export function contextualEntries(
  entries: readonly OfficeEntry[],
  actions: OfficeActions,
): OfficeEntry[] {
  const kept: OfficeEntry[] = [];
  for (const entry of entries) {
    if (entry.kind === 'submenu') {
      const inner = contextualEntries(entry.entries, actions);
      if (inner.length > 0)
        kept.push(unchanged(inner, entry.entries) ? entry : { ...entry, entries: inner });
      continue;
    }
    const action = entry.kind === 'item' ? actions[entry.id] : undefined;
    if (entry.kind === 'item' && entry.contextual && (!action || action.disabled)) continue;
    if (entry.kind === 'separator' && (kept.length === 0 || kept.at(-1)!.kind === 'separator'))
      continue;
    kept.push(entry);
  }
  if (kept.at(-1)?.kind === 'separator') kept.pop();
  return kept;
}

/** Marks an item or a submenu as copying the document out (docs/specs/013-workspace/copy-out.md). */
export function copiesOut(entry: OfficeEntry): OfficeEntry {
  return entry.kind === 'separator' ? entry : { ...entry, copyOut: true };
}

/** The ids of every item that copies the document out: marked, or inside a marked submenu. */
export function copyOutIds(catalogue: OfficeCatalogue): ReadonlySet<string> {
  const ids = new Set<string>();
  const walk = (entries: readonly OfficeEntry[], marked: boolean) => {
    for (const entry of entries) {
      if (entry.kind === 'item' && (marked || entry.copyOut)) ids.add(entry.id);
      if (entry.kind === 'submenu') walk(entry.entries, marked || entry.copyOut === true);
    }
  };
  for (const menu of catalogue) walk(menu.entries, false);
  return ids;
}

/** A kind's bindings less those that copy the document out, while the session may not (copy-out.md "How the editor
 *  holds it"): unbound, an item is not drawn, its toolbar control is not drawn and its shortcut runs nothing. */
export function withoutCopyOut(
  actions: OfficeActions,
  catalogue: OfficeCatalogue,
  copyOut: boolean,
): OfficeActions {
  if (copyOut) return actions;
  const ids = copyOutIds(catalogue);
  return Object.fromEntries(Object.entries(actions).filter(([id]) => !ids.has(id)));
}

export function catalogueItems(catalogue: OfficeCatalogue): FoundItem[] {
  return catalogue.flatMap((menu) => itemsOf(menu.entries, [menu.label]));
}

// One entry of a context menu (office-shell.md "Context menus"): a menu item by its id, relabelled where the context
// names it otherwise ("Insert link") or offers it to fewer (a level of its own), an item or a submenu of the context's
// own, or a separator.
export type ContextEntrySpec =
  | string
  | { id: string; label?: string; level?: AccessLevel; contextual?: true }
  | OfficeItem
  | { kind: 'submenu'; id: string; label: string; entries: readonly ContextEntrySpec[] }
  | { kind: 'separator' };

// A context menu's entries, sharing the menus' items (their status, level and binding) by id, as commands. An id no menu holds is a
// fault of the kind's declaration, refused as it is built.
export function contextEntries(
  catalogue: OfficeCatalogue,
  specs: readonly ContextEntrySpec[],
): OfficeEntry[] {
  const byId = new Map(catalogueItems(catalogue).map(({ item }) => [item.id, item]));
  return specs.map((spec): OfficeEntry => {
    if (typeof spec === 'object' && 'kind' in spec)
      return spec.kind === 'submenu'
        ? { ...spec, entries: contextEntries(catalogue, spec.entries) }
        : spec;
    const id = typeof spec === 'string' ? spec : spec.id;
    const found = byId.get(id);
    if (!found) throw new Error(`context menu: no menu item ${id}`);
    // A context menu holds commands: a menu's check (Suggesting among the modes) is no check here.
    const { checkable: _check, ...item } = found;
    return typeof spec === 'string'
      ? item
      : {
          ...item,
          ...(spec.label ? { label: spec.label } : {}),
          ...(spec.level ? { level: spec.level } : {}),
          ...(spec.contextual ? { contextual: true as const } : {}),
        };
  });
}

/** A menu drawn with no shortcuts beside its items (a toolbar's choice menu, a list of names). */
export const noShortcuts = (): null => null;

// What a kind's catalogue gets wrong: a built item nothing runs, a shortcut its registry lacks, an id used twice.
export function catalogueFaults(
  catalogue: OfficeCatalogue,
  { bound, shortcuts }: { bound: readonly string[]; shortcuts: readonly string[] },
): string[] {
  const faults: string[] = [];
  const seen = new Set<string>();
  for (const { item } of catalogueItems(catalogue)) {
    if (seen.has(item.id)) faults.push(`${item.id}: used twice`);
    seen.add(item.id);
    if (item.status === 'built' && !bound.includes(item.id))
      faults.push(`${item.id}: built but nothing runs it`);
    if (item.shortcut && !shortcuts.includes(item.shortcut))
      faults.push(`${item.id}: shortcut ${item.shortcut} is not in the registry`);
  }
  return faults;
}

// The items the shell binds itself (OfficeTitleRow): File > Open's picker, the document's own Rename, Move, Move to
// trash, Make a copy and Share (where the session may use them), Help > Search the menus, Help > Keyboard shortcuts and
// Help's pages.
export const SHELL_BOUND_ITEMS: readonly string[] = [
  ...OFFICE_HELP_ITEMS,
  'open',
  'rename',
  'move',
  'move-to-trash',
  'make-a-copy',
  'share-with-others',
  'copy-link',
  'search-the-menus',
  'keyboard-shortcuts',
];
