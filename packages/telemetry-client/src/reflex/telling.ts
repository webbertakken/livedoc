// The part that waits: loaded once the page is idle (teller.ts), so nothing on a page loads later for it.

import { reflexEvent, type TelemetryAction, type TelemetryCategory } from '@livedoc/api-schema';
import { tellReflex } from '@webbertakken/reflex/page';
import { siteWords } from './words';

declare const process: { env: Record<string, string | undefined> };

/** The one path that the pages tell: the api answers it (apps/api/src/reflex-address.ts). */
const SMALL_ADDRESS = '/api/reflex';

/** This app's pages, as its build read them off its folders (packages/next-config/pages.js). */
const pagesOfThisApp = (): readonly string[] =>
  JSON.parse(process.env.NEXT_PUBLIC_REFLEX_PAGES ?? '[]') as string[];

export function beginTelling(version: string) {
  const reflex = tellReflex({
    vocabulary: siteWords(pagesOfThisApp()),
    version,
    path: SMALL_ADDRESS,
  });
  // The list of our events is far too long for a page, so the release alone holds it
  // (scripts/hand-over-to-reflex.mjs). What a page can send is held to it there and by its test.
  const tell = reflex.event as (category: string, action: string, type: string) => void;

  return {
    error: reflex.error,
    turn: reflex.turn,
    event: (category: TelemetryCategory, action: TelemetryAction, type?: string): void => {
      const event = reflexEvent(category, action, type);
      if (event) tell(...event);
    },
  };
}

export type Telling = ReturnType<typeof beginTelling>;
