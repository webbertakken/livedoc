// Writes all that docs.nu may tell Reflex as JSON (docs/specs/017-telemetry/reflex.md "The words"), for the release that
// hands it over (scripts/hand-over-to-reflex.mjs) and for whoever wants to read it:
//
//   node --import ../../scripts/ts-source-hooks.mjs scripts/reflex-words.ts
import { join, resolve } from 'node:path';
import { cliWords } from '@livedoc/agent-verbs/reflex-words';
import { pagesOf } from '@livedoc/next-config/pages';
import { siteWords } from '@livedoc/telemetry-client/reflex-words';
import { workerWords } from '@livedoc/worker-reflex/words';
import { reflexEvents } from '../app/every-event';

const APPS = resolve(import.meta.dirname, '../..');

/** Every app with pages, and where its addresses begin (docs/specs/016-platform/router-app.md). */
const SERVED_AT = { live: '', marketing: '', help: '/help', telemetry: '/telemetry' };

const pages = Object.entries(SERVED_AT).flatMap(([app, path]) =>
  pagesOf(join(APPS, app, 'app'), path),
);
const ofAVisit = siteWords([...new Set(pages)]);

const ofThePages = { ...ofAVisit, events: { ...ofAVisit.events, ...reflexEvents() } };

const ofOurOwn = workerWords(ofThePages);
const ofTheCli = cliWords();

// A project has one vocabulary. Its people are counted as the pages do, by their visits.
console.log(
  JSON.stringify(
    {
      ...ofTheCli,
      ...ofOurOwn,
      events: { ...ofTheCli.events, ...ofOurOwn.events },
      steps: [...new Set([...ofOurOwn.steps, ...ofTheCli.steps])],
      platforms: [...new Set([...ofOurOwn.platforms, ...ofTheCli.platforms])],
      sentences: Object.values(
        Object.fromEntries(
          [...ofTheCli.sentences, ...ofOurOwn.sentences].map((one) => [one.words, one]),
        ),
      ),
    },
    null,
    2,
  ),
);
