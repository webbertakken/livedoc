// The Worker as it is deployed (wrangler.toml): the app of index.ts, telling Reflex what it answers (telling.ts). Its
// packed file has the name of this one, for that of the api is `index.js` already, and Reflex keeps one source map for
// each name in a version.

import type { Env } from './env';
import app from './index';
import { telling } from './telling';

export default {
  fetch: (request, env, ctx) =>
    telling.answering(new URL(request.url).pathname, async () => app.fetch(request, env, ctx)),
} satisfies ExportedHandler<Env>;
