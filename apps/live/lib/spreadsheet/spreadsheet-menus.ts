// The spreadsheet's menus in the office shell (docs/specs/029-sheets/surface.md "Menu bar"; office-shell.md "Menus as
// data"): one entry per planned row of the parity matrix's menus, in its order, its words in Title Case (D125); a row
// left out (C3) has none. Each item names the least share level that sees it; what the grid runs now is `built`, the
// rest `comingSoon`, drawn dimmed until its phase lands. What an item does is bound by its id (spreadsheet-menu-bindings).
import type { AccessLevel } from '@livedoc/api-schema';
import type { NumberFormatKind, WorkbookFormat } from '@livedoc/sheets';
import { formatCodeDraw, formatNumber, serialFromParts } from '@livedoc/sheets';
import { convertedFormat } from '@livedoc/sheets/files';
import {
  copiesOut,
  type OfficeCatalogue,
  type OfficeEntry,
  type OfficeItem,
  type OfficeMenu,
} from '@/lib/office/office-catalogue';
import { officeReportAbuseItem } from '@/lib/office/office-help-pages';
import { ZOOM_ITEMS } from './spreadsheet-zoom';
import { recentFormatItemId } from './recent-formats';
import { functionMenuEntries } from './spreadsheet-function-menu';

/** File › Download's native formats, in Google's order: each item's id, the format it writes, its words. */
export const DOWNLOAD_ITEMS: readonly { id: string; format: WorkbookFormat; label: string }[] = [
  { id: 'download-xlsx', format: 'xlsx', label: 'Microsoft Excel (.xlsx)' },
  { id: 'download-ods', format: 'ods', label: 'OpenDocument (.ods)' },
  { id: 'download-fods', format: 'fods', label: 'Flat OpenDocument (.fods)' },
];

/** File › Download's text formats, the open sheet alone (files-and-print.md "Download", D118). */
export const SHEET_DOWNLOAD_ITEMS: readonly { id: string; format: 'csv' | 'tsv'; label: string }[] =
  [
    { id: 'download-csv', format: 'csv', label: 'Comma-separated values (.csv, current sheet)' },
    { id: 'download-tsv', format: 'tsv', label: 'Tab-separated values (.tsv, current sheet)' },
  ];

/** The id File › Convert is bound by; its words name the format it goes to. */
export const CONVERT_ITEM_ID = 'convert';
/** File › Settings (settings.md "Spreadsheet settings"): an Editor's. */
export const SETTINGS_ITEM_ID = 'settings';

const CONVERT_LABEL: Record<WorkbookFormat, string> = {
  xlsx: 'Convert to Excel (.xlsx)',
  ods: 'Convert to OpenDocument (.ods)',
  fods: 'Convert to OpenDocument (.ods)',
};

// The Number menu's examples (D190): 1000.12 (negative for Accounting and Financial, 0.1012 for Percent),
// 26 September 2008 15:59:00, and 24:01:00.
const EXAMPLE = 1000.12;
const EXAMPLE_PERCENT = 0.1012;
const EXAMPLE_MOMENT = serialFromParts(2008, 9, 26, 15, 59);
const EXAMPLE_DURATION = 1 + 1 / 1440;

/**
 * Format › Number's kinds the grid formats with, by item id, in Google's order, with their shortcut rows; `dp` where the
 * item fixes the decimals (Currency Rounded), and the value its example draws (formatting.md "Number formats", D190).
 */
export const NUMBER_FORMAT_ITEMS: readonly {
  id: string;
  label: string;
  nf: NumberFormatKind;
  dp?: number;
  example?: number;
  shortcut?: string;
}[] = [
  { id: 'number-automatic', label: 'Automatic', nf: 'auto' },
  { id: 'number-plain-text', label: 'Plain Text', nf: 'text' },
  {
    id: 'number-number',
    label: 'Number',
    nf: 'number',
    example: EXAMPLE,
    shortcut: 'format-as-decimal',
  },
  {
    id: 'number-percent',
    label: 'Percent',
    nf: 'percent',
    example: EXAMPLE_PERCENT,
    shortcut: 'format-as-percentage',
  },
  {
    id: 'number-scientific',
    label: 'Scientific',
    nf: 'scientific',
    example: EXAMPLE,
    shortcut: 'format-as-exponent',
  },
  { id: 'number-accounting', label: 'Accounting', nf: 'accounting', example: -EXAMPLE },
  { id: 'number-financial', label: 'Financial', nf: 'financial', example: -EXAMPLE },
  {
    id: 'number-currency',
    label: 'Currency',
    nf: 'currency',
    example: EXAMPLE,
    shortcut: 'format-as-currency',
  },
  {
    id: 'number-currency-rounded',
    label: 'Currency Rounded',
    nf: 'currency',
    dp: 0,
    example: EXAMPLE,
  },
  {
    id: 'number-date',
    label: 'Date',
    nf: 'date',
    example: EXAMPLE_MOMENT,
    shortcut: 'format-as-date',
  },
  {
    id: 'number-time',
    label: 'Time',
    nf: 'time',
    example: EXAMPLE_MOMENT,
    shortcut: 'format-as-time',
  },
  { id: 'number-date-time', label: 'Date Time', nf: 'datetime', example: EXAMPLE_MOMENT },
  { id: 'number-duration', label: 'Duration', nf: 'duration', example: EXAMPLE_DURATION },
];

/** Format › Font Size's sizes, Google's list. */
export const MENU_FONT_SIZES: readonly number[] = [6, 7, 8, 9, 10, 11, 12, 14, 18, 24, 36];

/** View › Freeze's fixed choices: rows or columns frozen, by item id. */
export const FREEZE_ITEMS: readonly { id: string; axis: 'r' | 'c'; count: number | 'active' }[] = [
  { id: 'freeze-no-rows', axis: 'r', count: 0 },
  { id: 'freeze-1-row', axis: 'r', count: 1 },
  { id: 'freeze-2-rows', axis: 'r', count: 2 },
  { id: 'freeze-up-to-row', axis: 'r', count: 'active' },
  { id: 'freeze-no-columns', axis: 'c', count: 0 },
  { id: 'freeze-1-column', axis: 'c', count: 1 },
  { id: 'freeze-2-columns', axis: 'c', count: 2 },
  { id: 'freeze-up-to-column', axis: 'c', count: 'active' },
];

type ItemOptions = Partial<
  Pick<OfficeItem, 'keywords' | 'checkable' | 'status' | 'shortcut' | 'note'>
>;

const item = (
  id: string,
  label: string,
  level: AccessLevel,
  options: ItemOptions = {},
): OfficeItem => ({ kind: 'item', id, label, level, status: 'comingSoon', ...options });

const built = (id: string, label: string, level: AccessLevel, options: ItemOptions = {}) =>
  item(id, label, level, { ...options, status: 'built' });

const submenu = (id: string, label: string, entries: OfficeEntry[]): OfficeEntry => ({
  kind: 'submenu',
  id,
  label,
  entries,
});

const SEPARATOR: OfficeEntry = { kind: 'separator' };

const menu = (id: string, label: string, entries: OfficeEntry[]): OfficeMenu => ({
  id,
  label,
  entries,
});

function fileMenu(format: WorkbookFormat): OfficeMenu {
  return menu('file', 'File', [
    submenu('new', 'New', [
      // Each in a new browser tab (templates.md "Where they show").
      built('new-spreadsheet', 'Spreadsheet', 'view'),
      built('new-from-template', 'From Template Gallery', 'view'),
    ]),
    built('open', 'Open', 'view', { shortcut: 'open' }),
    built('import', 'Import', 'edit'),
    // Copying out (docs/specs/013-workspace/copy-out.md): Make a Copy, Download, Keep a PDF copy, Print, Copy.
    copiesOut(built('make-a-copy', 'Make a Copy', 'view')),
    SEPARATOR,
    submenu('share', 'Share', [
      built('share-with-others', 'Share with Others', 'edit'),
      built('publish-to-web', 'Publish to Web', 'edit'),
    ]),
    copiesOut(
      submenu('download', 'Download', [
        ...DOWNLOAD_ITEMS.map(({ id, label }) => built(id, label, 'view')),
        built('download-pdf', 'PDF (.pdf)', 'view'),
        built('download-html', 'Web Page (.html, zipped)', 'view'),
        ...SHEET_DOWNLOAD_ITEMS.map(({ id, label }) => built(id, label, 'view')),
      ]),
    ),
    // Keep a PDF copy in LiveDoc: beside Download, so a download gains no step (files-and-print.md "Download").
    copiesOut(built('keep-pdf-copy', 'Keep a PDF copy in LiveDoc', 'view', { keywords: ['pdf'] })),
    built(CONVERT_ITEM_ID, CONVERT_LABEL[convertedFormat(format)], 'edit', {
      keywords: ['format', 'xlsx', 'ods'],
    }),
    SEPARATOR,
    built('rename', 'Rename', 'edit'),
    // LiveDoc's Trash, bound by the shell where the session may delete (files-and-print.md "Copies, sharing and
    // publishing").
    built('move-to-trash', 'Move to Trash', 'edit', { keywords: ['delete', 'bin'] }),
    SEPARATOR,
    submenu('version-history', 'Version History', [
      built('name-current-version', 'Name Current Version', 'edit'),
      built('see-version-history', 'See Version History', 'edit', {
        shortcut: 'open-revision-history',
      }),
    ]),
    built('details', 'Details', 'view'),
    built(SETTINGS_ITEM_ID, 'Settings', 'edit', {
      keywords: ['locale', 'time zone', 'calculation', 'cards'],
    }),
    SEPARATOR,
    copiesOut(built('print', 'Print', 'view', { shortcut: 'print' })),
  ]);
}

const EDIT_MENU = menu('edit', 'Edit', [
  built('undo', 'Undo', 'participate', { shortcut: 'undo' }),
  built('redo', 'Redo', 'participate', { shortcut: 'redo' }),
  SEPARATOR,
  built('cut', 'Cut', 'participate', { shortcut: 'cut' }),
  copiesOut(built('copy', 'Copy', 'view', { shortcut: 'copy' })),
  built('paste', 'Paste', 'participate', { shortcut: 'paste' }),
  submenu('paste-special', 'Paste Special', [
    built('paste-values-only', 'Values Only', 'participate', {
      shortcut: 'paste-values-only',
    }),
    built('paste-format-only', 'Format Only', 'edit'),
    built('paste-formula-only', 'Formula Only', 'edit'),
    built('paste-conditional-formatting-only', 'Conditional Formatting Only', 'edit'),
    built('paste-data-validation-only', 'Data Validation Only', 'edit'),
    built('paste-transposed', 'Transposed', 'edit'),
    built('paste-column-widths-only', 'Column Widths Only', 'edit'),
    built('paste-all-except-borders', 'All Except Borders', 'edit'),
  ]),
  SEPARATOR,
  submenu('move', 'Move', [
    built('move-row-up', 'Row Up', 'edit'),
    built('move-row-down', 'Row Down', 'edit'),
    built('move-column-left', 'Column Left', 'edit'),
    built('move-column-right', 'Column Right', 'edit'),
  ]),
  submenu('delete', 'Delete', [
    built('delete-values', 'Values', 'participate'),
    built('delete-rows', 'Row', 'edit'),
    built('delete-columns', 'Column', 'edit'),
    built('delete-cells-shift-up', 'Cells and Shift Up', 'edit'),
    built('delete-cells-shift-left', 'Cells and Shift Left', 'edit'),
  ]),
  SEPARATOR,
  built('find-and-replace', 'Find and Replace', 'view', {
    keywords: ['search'],
    shortcut: 'find-and-replace',
  }),
]);

const VIEW_MENU = menu('view', 'View', [
  submenu('show', 'Show', [
    built('show-gridlines', 'Gridlines', 'edit', { checkable: 'checkbox' }),
    // The person's own, kept in their browser (surface.md "Formula bar", D801).
    built('show-formula-bar', 'Formula Bar', 'view', { checkable: 'checkbox' }),
    built('show-formulas', 'Formulas', 'view', {
      checkable: 'checkbox',
      shortcut: 'show-all-formulas',
    }),
    built('show-protected-ranges', 'Protected Ranges', 'view', { checkable: 'checkbox' }),
  ]),
  submenu('freeze', 'Freeze', [
    ...FREEZE_ITEMS.slice(0, 4).map(freezeItem),
    SEPARATOR,
    ...FREEZE_ITEMS.slice(4).map(freezeItem),
  ]),
  // grid-and-editing.md "Groups and the outline": labels name the selection's lines (spreadsheet-menu-bindings.ts).
  submenu('group', 'Group', [
    built('group-rows', 'Group Rows', 'edit', { shortcut: 'group-rows-or-columns' }),
    built('group-columns', 'Group Columns', 'edit'),
    built('ungroup-rows', 'Ungroup Rows', 'edit', { shortcut: 'ungroup-rows-or-columns' }),
    built('ungroup-columns', 'Ungroup Columns', 'edit'),
    SEPARATOR,
    built('expand-all-row-groups', 'Expand All Row Groups', 'view'),
    built('collapse-all-row-groups', 'Collapse All Row Groups', 'view'),
    built('expand-all-column-groups', 'Expand All Column Groups', 'view'),
    built('collapse-all-column-groups', 'Collapse All Column Groups', 'view'),
  ]),
  SEPARATOR,
  submenu('comments', 'Comments', [
    // Someone who comments's (review.md "In the grid", D802).
    built('hide-comments', 'Hide Comments', 'participate', { checkable: 'radio' }),
    built('minimise-comments', 'Minimise Comments', 'participate', { checkable: 'radio' }),
    built('show-all-comments', 'Show All Comments', 'participate', { checkable: 'radio' }),
  ]),
  // spreadsheet.md "Sheets in the sheet bar": labelled with the count, opening All Sheets (D180).
  built('hidden-sheets', 'Hidden Sheets', 'edit'),
  SEPARATOR,
  submenu(
    'zoom',
    'Zoom',
    ZOOM_ITEMS.map(({ id, label }) => built(id, label, 'view', { checkable: 'radio' })),
  ),
  // surface.md "Layout": the title row, menus and toolbar step aside (D187, D188).
  built('full-screen', 'Full Screen', 'view'),
]);

function freezeItem({ id, axis, count }: (typeof FREEZE_ITEMS)[number]): OfficeItem {
  const noun = axis === 'r' ? 'Row' : 'Column';
  const label =
    count === 'active'
      ? `Up to ${noun}`
      : count === 0
        ? `No ${noun}s`
        : `${count} ${noun}${count > 1 ? 's' : ''}`;
  return built(id, label, 'edit', { checkable: 'radio' });
}

const INSERT_MENU = menu('insert', 'Insert', [
  submenu('insert-cells', 'Cells', [
    built('insert-cells-shift-right', 'Insert Cells and Shift Right', 'edit'),
    built('insert-cells-shift-down', 'Insert Cells and Shift Down', 'edit'),
  ]),
  submenu('insert-rows', 'Rows', [
    built('insert-rows-above', 'Insert 1 Row Above', 'edit'),
    built('insert-rows-below', 'Insert 1 Row Below', 'edit'),
  ]),
  submenu('insert-columns', 'Columns', [
    built('insert-columns-left', 'Insert 1 Column Left', 'edit'),
    built('insert-columns-right', 'Insert 1 Column Right', 'edit'),
  ]),
  built('insert-sheet', 'Sheet', 'edit', { shortcut: 'insert-new-sheet' }),
  SEPARATOR,
  built('insert-table', 'Table', 'edit'),
  built('insert-chart', 'Chart', 'edit'),
  built('insert-pivot-table', 'Pivot Table', 'edit'),
  submenu('insert-image', 'Image', [
    built('insert-image-in-cell', 'Insert Image in Cell', 'edit'),
    built('insert-image-over-cells', 'Insert Image over Cells', 'edit'),
  ]),
  item('insert-drawing', 'Drawing', 'edit'),
  SEPARATOR,
  // Google's function menu, the toolbar's Functions too (inserted-objects.md "Functions").
  { kind: 'submenu', id: 'insert-function', label: 'Function', entries: functionMenuEntries() },
  built('insert-link', 'Link', 'edit', { shortcut: 'insert-link' }),
  SEPARATOR,
  built('insert-checkbox', 'Checkbox', 'edit', { keywords: ['tick box'] }),
  built('insert-dropdown', 'Dropdown', 'edit'),
  built('insert-emoji', 'Emoji', 'edit'),
  SEPARATOR,
  built('insert-comment', 'Comment', 'participate', { shortcut: 'insert-or-edit-comment' }),
  built('insert-note', 'Note', 'edit', { shortcut: 'insert-or-edit-note' }),
]);

// Format, its Number items each with its example in `locale` (D190); none without one (the context menus' lookup).
// The recently used codes (D194) follow Duration, each an item with its example; none, no separator for them.
const recentEntries = (codes: readonly string[]): OfficeEntry[] =>
  codes.length === 0
    ? []
    : [
        SEPARATOR,
        ...codes.map((code, i) =>
          built(recentFormatItemId(i), code, 'edit', {
            checkable: 'radio',
            note: formatCodeDraw(EXAMPLE, code).text,
          }),
        ),
      ];

const formatMenu = (locale: string | null, recentCodes: readonly string[]) =>
  menu('format', 'Format', [
    built('theme', 'Theme', 'edit', { checkable: 'checkbox' }),
    SEPARATOR,
    submenu('number', 'Number', [
      ...NUMBER_FORMAT_ITEMS.map(({ id, label, nf, dp, example, shortcut }) =>
        item(id, label, 'edit', {
          checkable: 'radio',
          status: 'built',
          ...(shortcut ? { shortcut } : {}),
          ...(locale && example !== undefined
            ? { note: formatNumber(example, { nf, ...(dp === undefined ? {} : { dp }) }, locale) }
            : {}),
        }),
      ),
      ...recentEntries(recentCodes),
      SEPARATOR,
      built('custom-currency', 'Custom Currency', 'edit'),
      built('custom-date-and-time', 'Custom Date and Time', 'edit'),
      built('custom-number-format', 'Custom Number Format', 'edit'),
    ]),
    submenu('text', 'Text', [
      built('bold', 'Bold', 'edit', { checkable: 'checkbox', shortcut: 'bold' }),
      built('italic', 'Italic', 'edit', { checkable: 'checkbox', shortcut: 'italic' }),
      built('underline', 'Underline', 'edit', { checkable: 'checkbox', shortcut: 'underline' }),
      built('strikethrough', 'Strikethrough', 'edit', {
        checkable: 'checkbox',
        shortcut: 'strikethrough',
      }),
    ]),
    submenu('alignment', 'Alignment', [
      built('align-left', 'Left', 'edit', { checkable: 'radio', shortcut: 'left-align' }),
      built('align-centre', 'Centre', 'edit', { checkable: 'radio', shortcut: 'center-align' }),
      built('align-right', 'Right', 'edit', { checkable: 'radio', shortcut: 'right-align' }),
      SEPARATOR,
      built('align-top', 'Top', 'edit', { checkable: 'radio' }),
      built('align-middle', 'Middle', 'edit', { checkable: 'radio' }),
      built('align-bottom', 'Bottom', 'edit', { checkable: 'radio' }),
    ]),
    submenu('wrapping', 'Wrapping', [
      built('wrap-overflow', 'Overflow', 'edit', { checkable: 'radio' }),
      built('wrap-wrap', 'Wrap', 'edit', { checkable: 'radio' }),
      built('wrap-clip', 'Clip', 'edit', { checkable: 'radio' }),
    ]),
    submenu('rotation', 'Rotation', [
      built('rotate-none', 'None', 'edit', { checkable: 'radio' }),
      built('rotate-tilt-up', 'Tilt Up', 'edit', { checkable: 'radio' }),
      built('rotate-tilt-down', 'Tilt Down', 'edit', { checkable: 'radio' }),
      built('rotate-stack-vertically', 'Stack Vertically', 'edit', { checkable: 'radio' }),
      built('rotate-up', 'Rotate Up', 'edit', { checkable: 'radio' }),
      built('rotate-down', 'Rotate Down', 'edit', { checkable: 'radio' }),
      built('rotate-custom-angle', 'Custom Angle', 'edit'),
    ]),
    SEPARATOR,
    submenu(
      'font-size',
      'Font Size',
      MENU_FONT_SIZES.map((size) =>
        built(`font-size-${size}`, String(size), 'edit', { checkable: 'radio' }),
      ),
    ),
    submenu('merge-cells', 'Merge Cells', [
      built('merge-all', 'Merge All', 'edit'),
      built('merge-vertically', 'Merge Vertically', 'edit'),
      built('merge-horizontally', 'Merge Horizontally', 'edit'),
      built('unmerge', 'Unmerge', 'edit'),
    ]),
    SEPARATOR,
    built('convert-to-table', 'Convert to Table', 'edit', {
      shortcut: 'convert-range-to-table',
    }),
    built('conditional-formatting', 'Conditional Formatting', 'edit', { checkable: 'checkbox' }),
    built('alternating-colours', 'Alternating Colours', 'edit', { checkable: 'checkbox' }),
    SEPARATOR,
    built('clear-formatting', 'Clear Formatting', 'edit', { shortcut: 'clear-formatting' }),
  ]);

/** Data › Change View's item for the sheet's view at `i` (data-tools.md "Filters, filter views and slicers"). */
export const filterViewItemId = (i: number) => `filter-view-${i}`;

// Data › Change View: shown while the sheet has a view or a filter (`views` its views' names, null when hidden).
const changeViewEntries = (views: readonly string[] | null): OfficeEntry[] =>
  views === null
    ? []
    : [
        submenu('change-view', 'Change View', [
          ...views.map((title, i) =>
            built(filterViewItemId(i), title, 'view', { checkable: 'radio' }),
          ),
          ...(views.length ? [SEPARATOR] : []),
          built('close-filter-view', 'Close View', 'view'),
          built('save-as-filter-view', 'Save as Filter View', 'edit'),
        ]),
      ];

const dataMenu = (views: readonly string[] | null) =>
  menu('data', 'Data', [
    submenu('sort-sheet', 'Sort Sheet', [
      built('sort-sheet-a-to-z', 'A to Z', 'edit'),
      built('sort-sheet-z-to-a', 'Z to A', 'edit'),
    ]),
    submenu('sort-range', 'Sort Range', [
      built('sort-range-a-to-z', 'A to Z', 'edit'),
      built('sort-range-z-to-a', 'Z to A', 'edit'),
      built('sort-range-advanced', 'Advanced Range Sorting Options', 'edit'),
    ]),
    SEPARATOR,
    built('create-a-filter', 'Create a Filter', 'edit'),
    built('create-group-by-view', 'Create Group by View', 'view'),
    built('create-filter-view', 'Create Filter View', 'view'),
    ...changeViewEntries(views),
    built('add-a-slicer', 'Add a Slicer', 'edit'),
    SEPARATOR,
    built('protect-sheets-and-ranges', 'Protect Sheets and Ranges', 'view'),
    built('named-ranges', 'Named Ranges', 'view'),
    built('named-functions', 'Named Functions', 'view'),
    built('randomise-range', 'Randomise Range', 'edit'),
    SEPARATOR,
    built('column-stats', 'Column Stats', 'view'),
    built('data-validation', 'Data Validation', 'edit'),
    submenu('data-clean-up', 'Data Clean-up', [
      built('clean-up-suggestions', 'Clean-up Suggestions', 'edit'),
      built('remove-duplicates', 'Remove Duplicates', 'edit'),
      built('trim-whitespace', 'Trim Whitespace', 'edit'),
    ]),
    built('split-text-to-columns', 'Split Text to Columns', 'edit'),
  ]);
const DATA_MENU = dataMenu(null);

const TOOLS_MENU = menu('tools', 'Tools', [
  built('create-a-new-form', 'Create a New Form', 'edit'),
  // Google's Form menu, for the open sheet's form (settings.md "Manage Form", D821).
  submenu('manage-form', 'Manage Form', [
    built('manage-form-edit', 'Edit Form', 'view'),
    built('manage-form-live', 'Go to Live Form', 'view'),
    built('manage-form-send', 'Send Form', 'view'),
    built('manage-form-unlink', 'Unlink Form', 'edit'),
  ]),
  SEPARATOR,
  submenu('spelling', 'Spelling', [
    built('spell-check', 'Spell Check', 'edit'),
    // Each person's own words, whatever their role (settings.md "Spelling").
    built('personal-dictionary', 'Personal Dictionary', 'view'),
  ]),
  // Formula Suggestions and Formula Corrections are left out (settings.md "Suggestion controls", D573).
  submenu('suggestion-controls', 'Suggestion Controls', [
    built('enable-autocomplete', 'Enable Autocomplete', 'view', { checkable: 'checkbox' }),
    built('enable-named-function-suggestions', 'Enable Named Function Suggestions', 'view', {
      checkable: 'checkbox',
    }),
  ]),
  submenu('notification-settings', 'Notification Settings', [
    built('notification-rules', 'Notification Rules', 'edit'),
    built('comment-notifications', 'Comment Notifications', 'participate'),
  ]),
  built('accessibility', 'Accessibility', 'view', { keywords: ['screen reader'] }),
  SEPARATOR,
  built('activity-dashboard', 'Activity Dashboard', 'edit'),
]);

const HELP_MENU = menu('help', 'Help', [
  built('search-the-menus', 'Search the Menus', 'view', {
    shortcut: 'tool-finder',
    keywords: ['tool finder'],
  }),
  SEPARATOR,
  built('help', 'Help', 'view'),
  // Where the deployment takes abuse reports (docs/specs/016-platform/abuse-reports.md "Where"); anyone's.
  officeReportAbuseItem('Report Abuse'),
  SEPARATOR,
  built('privacy-policy', 'Privacy Policy', 'view'),
  built('terms-of-service', 'Terms of Service', 'view'),
  SEPARATOR,
  built('function-list', 'Function List', 'view'),
  built('keyboard-shortcuts', 'Keyboard Shortcuts', 'view', {
    shortcut: 'show-common-keyboard-shortcuts',
  }),
]);

/** The menus over the grid, whatever the file: the context menus take their items from these by id. */
export const SPREADSHEET_GRID_MENUS: OfficeCatalogue = [
  EDIT_MENU,
  VIEW_MENU,
  INSERT_MENU,
  formatMenu(null, []),
  DATA_MENU,
];

/**
 * The spreadsheet's menus for its file's format, the Number menu's examples drawn in its locale (D190), its recently
 * used codes after Duration (D194).
 */
// The Accessibility menu (settings.md "Accessibility settings", D576), after Help only while screen reader support is on.
const ACCESSIBILITY_MENU = menu('accessibility', 'Accessibility', [
  built('read-row', 'Read Row', 'view', { shortcut: 'read-row' }),
  built('read-column', 'Read Column', 'view', { shortcut: 'read-column' }),
  SEPARATOR,
  built('accessibility-settings', 'Accessibility Settings', 'view'),
]);

export function spreadsheetMenus(
  format: WorkbookFormat,
  locale: string,
  recentCodes: readonly string[] = [],
  // The open sheet's filter views by name for Data › Change View; null hides it.
  filterViews: readonly string[] | null = null,
  // Screen reader support on: the Accessibility menu shows after Help.
  screenReader = false,
): OfficeCatalogue {
  return [
    fileMenu(format),
    EDIT_MENU,
    VIEW_MENU,
    INSERT_MENU,
    formatMenu(locale, recentCodes),
    dataMenu(filterViews),
    TOOLS_MENU,
    HELP_MENU,
    ...(screenReader ? [ACCESSIBILITY_MENU] : []),
  ];
}
