// What a notebook import refuses, by name, with the words a person reads
// (docs/specs/020-import-export/remarkable-import.md "Errors"). Shared by the editor and the CLI.

export const RM_REJECTION_COPY = {
  'no-notebooks': 'No reMarkable notebooks found. Pick a .rmdoc file.',
  'zip-damaged': "This file couldn't be read.",
  'annotated-pdf': 'This is an annotated PDF or book. Only notebooks import for now.',
  'page-too-old': 'A page from older tablet software was skipped.',
  'page-unreadable': "A page couldn't be read and was skipped.",
  'notebook-too-big': 'This notebook is too big for one document.',
  'board-not-found': "The board this PDF came from can't be found.",
} as const;

/** `page-too-large` takes the landing's own words; `edited-since-import` names its tabs. */
export type RmRejection = keyof typeof RM_REJECTION_COPY | 'page-too-large' | 'edited-since-import';
export type RmFileRejection = 'no-notebooks' | 'zip-damaged' | 'annotated-pdf' | 'notebook-too-big';
export type RmPageRejection = 'page-too-old' | 'page-unreadable';

/** "Edited in LiveDoc since its last import: Page 2, Page 3." */
export const editedSinceImportCopy = (tabs: readonly string[]): string =>
  `Edited in LiveDoc since its last import: ${tabs.join(', ')}.`;
