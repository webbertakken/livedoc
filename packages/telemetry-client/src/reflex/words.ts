import { SiteVocabulary } from '@webbertakken/reflex/page';

/**
 * What the pages may tell Reflex (docs/specs/017-telemetry/reflex.md "The words"), given an app's pages. The pages and
 * the release that hands the words over both read it here, so the two can never differ.
 */
export const siteWords = (pages: readonly string[]) =>
  // Visits alone: counting visitors needs a cookie, and What We Collect says that counting sets none.
  SiteVocabulary.of({ users: 'visits', pages });
