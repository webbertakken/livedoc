// What this Worker tells Reflex (docs/specs/017-telemetry/reflex.md "The Workers"): how much it answers, and whatever it
// logs as an error. Only docs.nu's deploys set `REFLEX_URL` (hosted-vars.json); without it the log stays as it is.

import { env as bindings, waitUntil } from 'cloudflare:workers';
import { tellOfWorker } from '@livedoc/worker-reflex';
import { isStorageUnavailable } from './request-failure';
import type { Env } from './types';

const env = bindings as Env;

export const telling = tellOfWorker({
  reflex: env.REFLEX_URL,
  key: env.REFLEX_SITE_KEY,
  version: env.BUILD_ID,
  waitUntil,
  isAnOutage: isStorageUnavailable,
  log: console,
});
