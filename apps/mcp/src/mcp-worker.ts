// The Worker as it is deployed (wrangler.toml): the app of index.ts, telling Reflex how much it answers and whatever it
// logs as an error (docs/specs/017-telemetry/reflex.md "The Workers"). Its packed file has the name of this one, for that
// of the api is `index.js` already, and Reflex keeps one source map for each name in a version.

import { env as bindings, waitUntil } from 'cloudflare:workers';
import { tellOfWorker } from '@livedoc/worker-reflex';
import type { Env } from './env';
import app from './index';

const env = bindings as Env;

const telling = tellOfWorker({
  reflex: env.REFLEX_URL,
  key: env.REFLEX_SITE_KEY,
  version: env.BUILD_ID,
  waitUntil,
  // It keeps no database: what is away is the api's, which tells of it itself.
  isAnOutage: () => false,
  log: console,
});

export default {
  fetch: (request, env, ctx) =>
    telling.answering(new URL(request.url).pathname, async () => app.fetch(request, env, ctx)),
} satisfies ExportedHandler<Env>;
