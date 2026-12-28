import { API_ACTIONS } from '@livedoc/api-schema';
import { SiteVocabulary } from '@webbertakken/reflex/page';

/**
 * Our own sentences: which request failed, for a failure that is ours to repair (apps/live/lib/api/error-report.ts).
 * The longest goes first, for "sheet write failed" also ends in a shorter one.
 */
const sentences = [...API_ACTIONS]
  .sort((a, b) => b.length - a.length)
  .map((action) => ({
    words: `${action} failed: [status]`,
    owner: 'project' as const,
    means: `The api did not do what the editor asked: ${action}.`,
  }));

/**
 * What the pages may tell Reflex (docs/specs/017-telemetry/reflex.md "The words"), given an app's pages. The pages and
 * the release that hands the words over both read it here, so the two can never differ.
 */
export const siteWords = (pages: readonly string[]) =>
  // Visits alone: counting visitors needs a cookie, and What We Collect says that counting sets none.
  SiteVocabulary.of({ users: 'visits', pages, sentences });
