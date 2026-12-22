// How the office shell's title row, menu bar and toolbar are laid out (docs/specs/004-interface-design/office-shell.md
// "Title row"): shared by the row itself and by the one that keeps its place while a surface's code loads
// (OfficeOpeningTitleRow.tsx), so nothing moves when it arrives.

/** The row's own line: Back, the name over the menus, and the actions. */
export const OFFICE_TITLE_LINE =
  'flex items-start gap-1 pt-2 pr-4 pl-2 phone:items-center phone:py-1 phone:pr-1';
/** The name with its format's pill, star and move. */
export const OFFICE_NAME_LINE = 'flex h-(--text-name--line-height) min-w-0 items-center gap-1';
export const OFFICE_NAME_TEXT = 'text-name text-(--office-ink)';
export const OFFICE_FORMAT_PILL =
  'shrink-0 rounded-control border border-(--office-line) px-2 text-supporting text-(--office-muted) phone:hidden';
/** A menu's name on the menu bar. */
export const OFFICE_MENU_NAME = 'rounded-control px-2 py-0.5 text-body';
/** The toolbar's place under the title row, and the bar in it. */
export const OFFICE_TOOLBAR_BAND = 'px-4 pt-1.5 pb-2 phone:px-2';
export const OFFICE_TOOLBAR_BAR =
  'flex h-10 items-center rounded-full bg-(--office-toolbar) px-2 pointer-coarse:h-11';
