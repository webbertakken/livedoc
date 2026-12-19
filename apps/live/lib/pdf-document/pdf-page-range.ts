// A range of pages as a person types it (docs/specs/035-pdf-documents/files-print-and-sync.md "Printing": Pages):
// numbers from 1 and runs "1-3", joined by commas, in any order; each page once, in the file's order. A part that is
// no number or run of numbers is a page's label ("iv"), or a run of two labels ("i-iv"), matched as Go to page
// matches one (organising-pages.md "Page labels"). Pure.
import { PdfView } from './pdf-view';

const PART = /^(\d+)(?:\s*[-\u2013]\s*(\d+))?$/u;
const DASH = /[-\u2013]/gu;

/** The pages a part names by labels, from and to by index; null where it names none. */
function labelled(
  part: string,
  labels: readonly (string | null)[],
): readonly [number, number] | null {
  // Labels are matched only as labels: a number is a page's number, as Go to page reads one.
  const page = (typed: string) =>
    /^\d+$/u.test(typed.trim()) ? null : PdfView.parsePage(typed, labels);
  const one = page(part);
  if (one !== null) return [one, one];
  // A label may hold a dash itself ("A-1"): each dash is tried as the run's.
  for (const dash of part.matchAll(DASH)) {
    const from = page(part.slice(0, dash.index));
    const to = page(part.slice(dash.index + 1));
    if (from !== null && to !== null && from <= to) return [from, to];
  }
  return null;
}

/**
 * The pages' indexes (from 0), ascending and each once; null where the text is no range of pages 1 to `count`.
 * `labels`: each page's label, null where it has none; none where labels are not read.
 */
export function parsePageRange(
  text: string,
  count: number,
  labels: readonly (string | null)[] = [],
): number[] | null {
  const parts = text.split(',').map((part) => part.trim());
  if (parts.every((part) => part === '')) return null;
  const pages = new Set<number>();
  for (const part of parts) {
    if (part === '') continue;
    const found = PART.exec(part);
    const run: readonly [number, number] | null = found
      ? [Number(found[1]) - 1, (found[2] === undefined ? Number(found[1]) : Number(found[2])) - 1]
      : labels.length === count
        ? labelled(part, labels)
        : null;
    if (!run) return null;
    const [from, to] = run;
    if (from < 0 || to < from || to >= count) return null;
    for (let page = from; page <= to; page += 1) pages.add(page);
  }
  return [...pages].sort((a, b) => a - b);
}

/** Said under the field for a range that is none (files-print-and-sync.md "Printing"). */
export const pageRangeProblem = (count: number): string => `Pages like 1-3, 8, from 1 to ${count}.`;
