// What this Worker tells Reflex (docs/specs/017-telemetry/reflex.md "The Workers"): how much it answers, whatever it logs
// as an error, and the events that it counts. Only docs.nu's deploys set `REFLEX_URL`; without it nothing is told.

import { env as bindings, waitUntil } from 'cloudflare:workers';
import { tellOfWorker } from '@livedoc/worker-reflex';
import type { Env } from './env';

const env = bindings as Env;

export const telling = tellOfWorker({
  reflex: env.REFLEX_URL,
  key: env.REFLEX_SITE_KEY,
  version: env.BUILD_ID,
  waitUntil,
  // It keeps no database: what is away is the api's, which tells of it itself.
  isAnOutage: () => false,
  log: console,
});
