// Every page of docs.nu as Reflex may be told of it (docs/specs/017-telemetry/reflex.md "The words"), read off the
// folders of each app. Only the tests and the release run it, never the dashboard.

import { join, resolve } from 'node:path';
import { pagesOf } from '@livedoc/next-config/pages';
import { siteWords } from '@livedoc/telemetry-client/reflex-words';

const APPS = resolve(import.meta.dirname, '../..');

/** Every app with pages, and where its addresses begin (docs/specs/016-platform/router-app.md). */
const SERVED_AT = { live: '', marketing: '', help: '/help', telemetry: '/telemetry' };

/** What a visit may tell, in any app. */
export const wordsOfVisits = (): ReturnType<typeof siteWords> =>
  siteWords([
    ...new Set(
      Object.entries(SERVED_AT).flatMap(([app, path]) => pagesOf(join(APPS, app, 'app'), path)),
    ),
  ]);
