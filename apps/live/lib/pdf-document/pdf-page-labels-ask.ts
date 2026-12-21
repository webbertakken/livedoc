// What Page labels asks and says (docs/specs/035-pdf-documents/organising-pages.md "Page labels", "Errors"): its copy,
// the fields as typed read into the pages and range applied, or why not, and the labels line under the fields. Pure.
import {
  PDF_PAGE_LABEL_MAX_START,
  PageLabels,
  type PageLabelRange,
  type PageLabelStyle,
} from '@livedoc/pdf-documents';
import type { PdfLabelsApplied } from './pdf-page-labels';

/** How many labels the line under the fields shows before "…". */
export const PDF_LABELS_SHOWN = 3;

export const PdfPageLabelsCopy = {
  title: 'Page labels',
  pages: 'Pages',
  all: 'All pages',
  some: 'From',
  fromPage: 'From page',
  to: 'to',
  toPage: 'To page',
  style: 'Style',
  prefix: 'Prefix',
  startAt: 'Start at',
  action: 'Apply',
  styles: {
    '1': '1, 2, 3',
    i: 'i, ii, iii',
    I: 'I, II, III',
    a: 'a, b, c',
    A: 'A, B, C',
    none: 'None',
  } satisfies Record<PageLabelStyle, string>,
  shown: (labels: readonly string[], more: boolean) =>
    `Labels: ${labels.join(', ')}${more ? ', …' : ''}`,
  numbered: 'These pages are called by their numbers.',
  notANumber: `Start at a whole number from 1 to ${PDF_PAGE_LABEL_MAX_START.toLocaleString('en-GB')}.`,
  noPage: (page: string, count: number) =>
    `There is no page ${page}. This PDF has ${count} ${count === 1 ? 'page' : 'pages'}.`,
  backwards: 'The first page comes after the last.',
  labelled: (first: number, last: number, from: string, to: string) =>
    first === last
      ? `Page ${first} labelled ${from}.`
      : `Pages ${first} to ${last} labelled ${from} to ${to}.`,
} as const;

/** Page labels' fields as typed. */
export type PdfLabelsFields = {
  readonly all: boolean;
  readonly from: string;
  readonly to: string;
  readonly style: PageLabelStyle;
  readonly prefix: string;
  readonly start: string;
};

/** Why Page labels cannot apply what was typed (organising-pages.md "Telemetry and observability"). */
export type PdfLabelsRefusal = 'not-a-number' | 'no-page' | 'backwards';

export type PdfLabelsRead =
  | { readonly ok: true; readonly applied: PdfLabelsApplied }
  | { readonly ok: false; readonly reason: PdfLabelsRefusal; readonly said: string };

const WHOLE = /^\d+$/u;

/** The range typed; null where Start at is no whole number from 1 to the most a range starts from. */
function rangeOf({ style, prefix, start }: PdfLabelsFields): PageLabelRange | null {
  const typed = start.trim();
  if (!WHOLE.test(typed)) return null;
  return PageLabels.parseRange({ style, prefix, start: Number(typed) });
}

/** The fields read for a PDF of `count` pages: the pages by index and the range, or why not. */
export function readPdfLabelsFields(fields: PdfLabelsFields, count: number): PdfLabelsRead {
  const range = rangeOf(fields);
  if (!range) return { ok: false, reason: 'not-a-number', said: PdfPageLabelsCopy.notANumber };
  if (fields.all) return { ok: true, applied: { first: 0, last: count - 1, range } };
  const pages = [fields.from, fields.to].map((typed) => typed.trim());
  const outside = pages.find(
    (typed) => !WHOLE.test(typed) || Number(typed) < 1 || Number(typed) > count,
  );
  if (outside !== undefined)
    return { ok: false, reason: 'no-page', said: PdfPageLabelsCopy.noPage(outside, count) };
  const [from, to] = pages.map(Number) as [number, number];
  if (from > to) return { ok: false, reason: 'backwards', said: PdfPageLabelsCopy.backwards };
  return { ok: true, applied: { first: from - 1, last: to - 1, range } };
}

/** The line under the fields: the labels the pages will take, the first few then "…"; null where it cannot be told. */
export function pdfLabelsLine(fields: PdfLabelsFields, count: number): string | null {
  const read = readPdfLabelsFields(fields, count);
  if (!read.ok) return null;
  const { first, last, range } = read.applied;
  const pages = last - first + 1;
  const labels = Array.from({ length: Math.min(pages, PDF_LABELS_SHOWN) }, (_, at) =>
    PageLabels.format(range, range.start + at),
  );
  if (labels.every((label) => label === '')) return PdfPageLabelsCopy.numbered;
  return PdfPageLabelsCopy.shown(labels, pages > PDF_LABELS_SHOWN);
}
