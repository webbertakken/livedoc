// Writes what Reflex calls the events that docs.nu tells it as JSON (docs/specs/017-telemetry/reflex.md "The names"),
// for the release that hands it over (scripts/hand-over-to-reflex.mjs) and for whoever wants to read it:
//
//   node --import ../../scripts/ts-source-hooks.mjs scripts/reflex-names.ts
import { reflexEvents } from '../app/every-event';
import { reflexNames } from '../app/reflex-names';
import { wordsOfVisits } from '../app/reflex-pages';

console.log(JSON.stringify(reflexNames({ ...reflexEvents(), ...wordsOfVisits().events })));
