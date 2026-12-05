// Insert › Function and the toolbar's Functions (docs/specs/029-sheets/inserted-objects.md "Functions"): Google's menu,
// the first five, then All, then a submenu per category of the function catalogue, each its built functions A to Z,
// so the menu offers nothing the grid cannot answer. Every place has its own id; FUNCTION_ITEMS names the function
// each runs. The places under All and the first five are unlisted, so Search the Menus finds a function once (D807).
import { FUNCTION_CATEGORIES, FUNCTION_CATEGORY, type FunctionCategory } from '@livedoc/sheets';
import type { OfficeEntry, OfficeItem } from '@/lib/office/office-catalogue';

/** The functions the menu opens with, in Google's order. */
export const FIRST_FUNCTIONS = ['SUM', 'AVERAGE', 'COUNT', 'MAX', 'MIN'] as const;

// The categories' words in the menu (Title Case, D125).
const CATEGORY_LABEL: Partial<Record<FunctionCategory, string>> = { 'Plan cards': 'Plan Cards' };

const placeOf = (category: FunctionCategory) => category.toLowerCase().replace(/ /g, '-');

const NAMES = Object.keys(FUNCTION_CATEGORY).sort();

function place(where: string, names: readonly string[], unlisted: boolean) {
  return names.map((name): OfficeItem => ({
    kind: 'item',
    id: `function-${where}-${name.toLowerCase()}`,
    label: name,
    level: 'participate',
    status: 'built',
    ...(unlisted ? { unlisted: true as const } : {}),
  }));
}

const ENTRIES: readonly OfficeEntry[] = [
  ...place('first', FIRST_FUNCTIONS, true),
  { kind: 'separator' },
  { kind: 'submenu', id: 'functions-all', label: 'All', entries: place('all', NAMES, true) },
  ...FUNCTION_CATEGORIES.map((category): OfficeEntry => ({
    kind: 'submenu',
    id: `functions-${placeOf(category)}`,
    label: CATEGORY_LABEL[category] ?? category,
    entries: place(
      placeOf(category),
      NAMES.filter((name) => FUNCTION_CATEGORY[name] === category),
      false,
    ),
  })),
];

/** The menu's entries: Insert › Function's, and the toolbar's Functions opens the same. */
export const functionMenuEntries = (): readonly OfficeEntry[] => ENTRIES;

/** Each place's item id, the function it starts. */
export const FUNCTION_ITEMS: Readonly<Record<string, string>> = Object.fromEntries(
  ENTRIES.flatMap((entry) =>
    entry.kind === 'item' ? [entry] : entry.kind === 'submenu' ? entry.entries : [],
  ).flatMap((entry) => (entry.kind === 'item' ? [[entry.id, entry.label]] : [])),
);
