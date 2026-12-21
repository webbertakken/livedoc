// What text recognition says (docs/specs/035-pdf-documents/scans.md "Recognising", "Errors"; reading-surface.md
// "Notices"): the scans notice, the run's progress, the dialog, and how a run that ended says what went wrong.
import type { RecognitionSummary } from './pdf-recognition-run';

export const PDF_SCANS_COPY = {
  notice: 'These pages are scans. Recognise their text to find and mark words.',
  action: 'Recognise text',
  title: 'Recognise text',
  languages: 'Languages',
  languagesMost: (most: number) => `Up to ${most} languages at a time.`,
  download: 'The first time, about 4 MB is downloaded; each further language about 3 MB.',
  primary: 'Recognise',
  cancel: 'Cancel',
  rangeLabel: 'Pages to recognise',
  noLanguage: 'Choose a language.',
} as const;

/** The notice bar's sentence while a run goes on: the page being read. */
export const recognitionProgress = (done: number, total: number): string =>
  `Recognising text: page ${Math.min(done + 1, total)} of ${total}`;

/** "3", "3 and 5", "3, 5 and 9". */
const listed = (pages: readonly number[]): string =>
  pages.length === 1 ? String(pages[0]) : `${pages.slice(0, -1).join(', ')} and ${pages.at(-1)}`;

export const RECOGNITION_ERRORS = {
  load: "Text recognition couldn't load. Check your connection and try again.",
  memory: 'This device ran out of memory. Recognise fewer pages at a time.',
  nothing: 'None of these pages is a scan without text.',
} as const;

/** What a run that ended says, or null where all went well or it was cancelled; `asked`, the pages it was asked. */
export function recognitionProblem(summary: RecognitionSummary, asked: number): string | null {
  if (asked === 0) return RECOGNITION_ERRORS.nothing;
  if (summary.ended === 'load' || summary.ended === 'memory')
    return RECOGNITION_ERRORS[summary.ended];
  const said: string[] = [];
  if (summary.failed.length > 0)
    said.push(
      `${summary.failed.length === 1 ? 'Page' : 'Pages'} ${listed(summary.failed)} couldn't be read.`,
    );
  if (summary.empty.length > 0)
    said.push(
      `No text was found on ${summary.empty.length === 1 ? 'page' : 'pages'} ${listed(summary.empty)}.`,
    );
  return said.length > 0 ? said.join(' ') : null;
}
