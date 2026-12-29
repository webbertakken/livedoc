// Writes all that docs.nu may tell Reflex as JSON (docs/specs/017-telemetry/reflex.md "The words"), for the release that
// hands it over (scripts/hand-over-to-reflex.mjs) and for whoever wants to read it:
//
//   node --import ../../scripts/ts-source-hooks.mjs scripts/reflex-words.ts
import { cliWords } from '@livedoc/agent-verbs/reflex-words';
import { workerWords } from '@livedoc/worker-reflex/words';
import { reflexEvents } from '../app/every-event';
import { wordsOfVisits } from '../app/reflex-pages';

const ofAVisit = wordsOfVisits();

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
