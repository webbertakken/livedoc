// The part that waits: loaded once the page is idle (teller.ts), so nothing on a page loads later for it.

import { tellReflex } from '@webbertakken/reflex/page';
import { siteWords } from './words';

declare const process: { env: Record<string, string | undefined> };

/** The one path that the pages tell: the api answers it (apps/api/src/reflex-address.ts). */
const SMALL_ADDRESS = '/api/reflex';

/** This app's pages, as its build read them off its folders (packages/next-config/pages.js). */
const pagesOfThisApp = (): readonly string[] =>
  JSON.parse(process.env.NEXT_PUBLIC_REFLEX_PAGES ?? '[]') as string[];

export const beginTelling = (version: string) =>
  tellReflex({ vocabulary: siteWords(pagesOfThisApp()), version, path: SMALL_ADDRESS });

export type Telling = Pick<ReturnType<typeof beginTelling>, 'error' | 'turn'>;
