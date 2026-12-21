// What Find text to redact's panel says (docs/specs/035-pdf-documents/redaction-and-protection.md "Finding text to
// redact"): the patterns' names, its progress, and its results under their pages' headings. Pure.
import {
  PDF_REDACTION_FIND_MAX,
  type PageInfo,
  type RedactionPattern,
} from '@livedoc/pdf-documents';
import type { RedactionFindProgress, RedactionFound } from './pdf-redaction-find';

export const REDACTION_PATTERN_NAMES: Readonly<Record<RedactionPattern, string>> = {
  email: 'Email addresses',
  phone: 'Phone numbers',
  date: 'Dates',
  card: 'Credit card numbers',
  identity: 'National identity numbers',
};

const count = (n: number): string => n.toLocaleString('en-GB');

/** What the panel says of a search: its progress, then how many it found, or that it found more than it lists. */
export function redactFindStatus(progress: RedactionFindProgress | null, pages: number): string {
  if (!progress) return '';
  if (progress.more)
    return `More than ${count(PDF_REDACTION_FIND_MAX)} found. Narrow the search to see the rest.`;
  if (progress.searched < pages)
    return `Searching page ${count(progress.searched + 1)} of ${count(pages)}…`;
  const found = progress.results.length;
  return found === 0 ? 'No results' : found === 1 ? '1 result' : `${count(found)} results`;
}

export type RedactFindGroup = { heading: string; results: RedactionFound[] };

/** The results under their pages' headings, "Page 3" or its label, in page order. */
export function redactFindGroups(
  results: readonly RedactionFound[],
  pages: readonly Pick<PageInfo, 'label'>[],
): RedactFindGroup[] {
  const groups = new Map<number, RedactFindGroup>();
  for (const result of results) {
    const group = groups.get(result.page) ?? {
      heading: `Page ${pages[result.page]?.label ?? result.page + 1}`,
      results: [],
    };
    group.results.push(result);
    groups.set(result.page, group);
  }
  return [...groups.values()];
}
