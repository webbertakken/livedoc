# End-to-end tests

A **Playwright** suite that drives the real editor in a real browser, against
the production build and the real api worker. It is the layer Vitest cannot
reach ([Testing](testing.md)): unit tests exercise pure helpers, and jsdom
tests render single hooks and components, but none of them runs the whole
editor with real layout, real pointer and keyboard input, the static export
and a round trip through the api and D1. Every regression chased by hand in
that layer (the "maximum update depth" pan-loop report, panel-gating bugs,
dialog behaviour, a board losing its kind on reload) is the reason a focused
test lives here.

## When it runs

The suite is a **per-PR merge gate**. **Every one of its jobs** (below) is a required status check
on `main` beside CI's jobs ([CI](testing.md#ci)), so a pull request whose change breaks a browser flow
cannot merge. A check is named after its job, so renaming a job or changing the shard count
updates the `main` ruleset's required checks in the same change; until then a pull request waits
on a check that never reports, or merges without one. A post-merge-only run let regressions land unseen and kept `main` red for
hours at a time while later pull requests inherited the failure.

The repository is public, so GitHub-hosted runners cost nothing; the price of the gate is the
run's wall time, which runs beside CI's jobs and **stays within 5 minutes**, so the gate never
holds back a merge for longer than CI itself does. The run needs no secret, no
Cloudflare account and no deployed environment: the stack is local to the runner
([The stack under test](#the-stack-under-test)), so a pull request from a fork runs it too.

The browser suite is its own workflow, `e2e.yml` (named **E2E Smoke**), triggered on:

- **`pull_request`**: every pull request, the gate;
- **push to `main`**: the merged result, since a pull request is tested against the `main` it
  was opened on; and
- **`workflow_dispatch`**: by hand against any branch; such a run is not attached to a pull
  request, so it never stands in for the required check.

A new run on the same ref cancels the one in flight (`concurrency`), so pushing again to a
pull request never queues two runs of the suite.

It runs **every** spec file in `apps/live/e2e/` (bar the opt-in Drive, perf and WebKit projects),
spread over parallel jobs so the wall time is the slowest job, not the sum:

| Job                 | Builds                | Runs                                                                                                                                             |
| ------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Smoke shard i/6** | live                  | `test:e2e:smoke --shard=i/6`: a sixth of the `chromium` project's tests; shard 1 then runs `test:e2e:budget` ([Timing budgets](#timing-budgets)) |
| **Sites audit**     | live, help, telemetry | `test:e2e:sites` but the marketing site: the `sites` project, `optical-audit-sites.spec.ts`; then the `armed` and `self-hosted` projects         |
| **Marketing audit** | live, then marketing  | `test:e2e:sites` for the marketing site alone                                                                                                    |
| **Signed-in specs** | live                  | the `account` project ([Signed-in specs](#signed-in-specs)), then the `workbench` project                                                        |
| **Office files**    | live                  | `test:e2e:office`: the `office` project, the specs in `apps/live/e2e/office/`, in 3 shards ([Office files](#office-files))                       |

Only the sites and marketing audits open help, telemetry and marketing, so only their jobs pay for those builds.
Marketing has a job of its own: its licences page runs Next's analyzer in each other app, the longest build of all
(3 to 4 minutes), which left the shared job 7 to 8 of its 10 minutes and a stalled registry fetch past them. It
builds after live, as `turbo.json` orders it: the analyzer runs on each app's Turbopack cache, and beside the app's
own build the two corrupt it. Each job keeps a cache of its own (`sites`, `marketing`).
Locally `test:e2e` runs the `chromium`, `budget` and `sites` projects together, as one run.

Cost controls, all in `e2e.yml` and `playwright.config.ts`:

- **Chromium only** (`--project=chromium`); no Firefox / WebKit. A `webkit` project exists
  only when `E2E_WEBKIT=1` is set (after `playwright install webkit`) and runs just
  `import-images.spec.ts`, the image import pipeline's Safari path
  ([Import image pipeline](../020-import-export/import-image-pipeline.md)), `quick-style-swatch-rows.spec.ts` and
  `this-browser-unvisited.spec.ts`, the words for what Safari deletes
  ([Offline Mode](../006-document/offline-mode.md#what-webkit-deletes)); CI never sets it.
  `E2E_ENGINES=1` adds `office-firefox`, `office-webkit`, `office-phone` and `office-tablet`, a text document's journey,
  audit and offline specs ([Browsers and devices](../034-text-documents/text-document.md#browsers-and-devices)), run
  on the reference workstation before each quality gate; CI never sets it either.
- **Playwright's container image** (`mcr.microsoft.com/playwright:v<version>-noble`) runs the job:
  Chromium and its system libraries come with it, so no run downloads a browser or apt-installs its
  dependencies. The tag is the locked `@playwright/test` version; the workflow's first check fails,
  naming the tag to set, when a Playwright bump leaves the image behind.
- **Focused tests, not a matrix.** Each spec file proves what only a browser
  can show for one feature; breadth and edge cases stay in unit tests, where
  they are cheap.
- **Parallel everywhere** (`fullyParallel`): 4 workers in CI, one per vCPU of the GitHub runner,
  and Playwright's default locally. Tests stay independent because each opens a fresh browser
  context, so a fresh guest owner whose documents no other test sees.
- **Guest signatures enforced** by default, as production runs them: `scripts/e2e-stack.mjs` gives the api
  worker a test-only `BETTER_AUTH_SECRET`, whose derived key signs every guest id and makes owner-scoped routes
  require the signature ([Auth + guest access](../014-identity/auth-and-guest-access.md) "Signed guest ids").
  `E2E_GUEST_SIG_ENFORCE=0` leaves the secret blank, a guest-only host that signs nothing.
  A spec seeds through a signed guest: `mintSignedGuest` + `ownerHeaders` for Playwright
  requests, `pageOwnerHeaders` for calls made inside the page (`apps/live/e2e/fixtures.ts`). A
  hand-made `crypto.randomUUID()` owner is refused (401), and so is any entry path that sends an
  unsigned id.
- **Sharded** (`--shard=i/6`, the matrix in `e2e.yml`): Playwright splits the `chromium` project's
  tests evenly by count across six jobs; each boots its own stack, so shards share nothing.
- **Shards sized to the floor, not beyond.** Every shard pays about two minutes before its first
  test (container, install, the live build), and the Sites and Marketing audits take about 4 and 5 minutes. The shard count is the smallest that keeps the slowest shard within that
  floor: more shards finish no sooner, and each takes one of the account's 20 concurrent runner
  slots that every other pull request's run waits on. When the suite grows past the floor, the
  shard count grows with it.
- **No type check in the builds**: `e2e.yml` sets `BUILD_SKIP_TYPECHECK=1`, so `next build` skips its
  own type check (`typescriptConfig()` in `@livedoc/next-config`, shared by the five Next
  apps). CI's required Checks job already type-checks every app with `tsc --noEmit` against the
  same tsconfig; repeating it cost each live build about 40 seconds. Deploys leave it unset.
- **A warm build cache**: each job restores Turbopack's build cache (`.next/cache`) from the latest
  run on `main` before it builds, so it compiles only what changed
  (`.github/actions/next-cache-restore`, the one place its key is made). Only runs on `main` save it,
  keyed by version, lockfile and commit, one copy per set of builds (`live`,
  `sites`, `marketing`; the signed-in job reads `live`, the same build); pull requests read it and never write their own, so they cannot evict it. Turbopack
  re-checks every input, so a cache from an older commit only ever saves work, and a lockfile change
  starts cold. Each restore logs `[next-cache] <name>: restored <key>` or a miss. A cache only ever
  saves time: every build runs through `scripts/next-build-cold-retry.sh`, which, when a build fails
  on a restored cache, warns, wipes it and builds once more from cold. Bumping the key's version
  discards every cache saved so far.
- **No dependency cache** in the e2e jobs: in the container its store path never matches a saved
  cache, so `setup-node`'s `cache: pnpm` only cost a 75-second save per job, while a cold
  `pnpm install` takes about 15 seconds.
- `retries: 1` in CI, a 30-second per-test timeout and a 10-minute job timeout (twice the budget),
  so a hung run fails fast instead of burning minutes.
- **Traces of first failures** in CI (`retain-on-first-failure`): a test that fails and then passes
  on retry still keeps the trace of its failing attempt, so a flaky test can be read rather than
  guessed at. Each invocation keeps its own artefacts (`test-results` and `playwright-report`, or
  their `-account`, `-armed`, `-self-hosted` and `-workbench` twins), since a run clears its output folder when it starts. `e2e.yml`
  uploads them whenever any holds a trace, a timed-out run included, one artefact per job
  (`playwright-report-shard-i`, `playwright-report-sites`, `playwright-report-account`). Locally a trace is kept for a
  retry only.
- **No waiting on what is not coming.** A helper waits for a thing only when the app owes it: no tour offers
  itself (tours start from the actions group's Start Tour button), so no helper dismisses one. `seedTab` returns once the seeded elements have
  finished popping in (`settledBox`), so a test never measures or drags a box that is still changing.
- **No model downloads.** The photo-import tests stub the handwriting reader
  and serve the boundary model's weights from the app itself; nothing pulls
  weights over the wire.

## The stack under test

The suite runs against the **real production build**, the live app's
`output: 'export'` static bundle plus the real api worker on local D1,
so it exercises exactly what ships, not a dev-only code path.
The stack serves whatever `apps/live/out` holds and never rebuilds it, so locally run
`pnpm --filter @livedoc/live build` first; an old `out/` fails audits for code that has since changed.

`scripts/e2e-stack.mjs` boots the stack Playwright's `webServer` waits on:

1. **api**: `apps/api` on Miniflare (`scripts/e2e-api.mjs`, [The api worker](#the-api-worker)) on a fixed port,
   with `db:migrate:local` applied to a fresh local D1 so persistence works.
   `TELEMETRY_ENABLED` unset (the suite asserts on the app, not the
   events pipe), and `AI_ALLOWED_ORIGINS` blanked with `--var` (production
   declares it in `[vars]`, which would refuse the localhost editor). Every var that decides sign-in
   (`BETTER_AUTH_SECRET`, `BETTER_AUTH_SECRETS`, `EMAIL_OUTBOX`, `APP_BASE_URL`, `RESEND_API_KEY`,
   `GOOGLE_AUTH_CLIENT_ID`, `GOOGLE_AUTH_CLIENT_SECRET`) is passed explicitly, so a developer's
   `apps/api/.dev.vars` never changes the answer: a guest stack is guest-only (sign-in on would start guest
   documents in This Browser), and `APP_BASE_URL` stays blank there because the local worker simulates the
   `EMAIL` binding, which alone is a sign-in method once a base URL exists.
2. **live**: the static `apps/live/out` served by a minimal Node
   server that reproduces the three things the production router +
   live worker do (so clean routes and the document placeholder resolve
   identically to prod):
   - strip the `/live` `assetPrefix` so `/live/_next/*` resolves to
     `out/_next/*`;
   - rewrite every `/document/<id>` to the single placeholder
     `out/document/[id].html` ([Dedicated route for new-document creation](../007-editor/new-document-route.md): one HTML backs every document
     URL);
   - proxy `/api/*` to the api worker, WebSocket upgrades included (the realtime room), so the app is same-origin (no CORS
     surprises, mirroring the router), each request on a connection of its own. Every header passes both ways, as through the router: `Cookie` and `Origin`
     reach better-auth, and its `Set-Cookie` lands the session cookie on the live origin. A browser context names
     a client address of its own in the `e2e-client-address` cookie, which the proxy forwards as
     `CF-Connecting-IP`: each context is its own visitor to the api's per-address sign-in rate limits, as each
     person is behind Cloudflare, rather than the whole suite sharing loopback's one bucket;
   - serve `apps/help/out` under `/help/*` and `apps/telemetry/out` under `/telemetry/*`, their basePaths, as the
     router mounts them; a missing build answers a logged 404;
   - cache as production does ([Stale builds](../016-platform/stale-builds.md) "Caching rules"): every
     file goes out as Cloudflare's asset server sends it (`public, max-age=0, must-revalidate`, an
     ETag, 304 on a match), then through the router's rules, run from the router's own
     `apps/router/src/cache-policy.ts` (pages `no-store`, build assets immutable, a missing asset a
     plain-text 404). `E2E_CACHE_POLICY=off` serves without the router's rules, as production did
     before them;
   - compress as Cloudflare does for docs.nu: a file goes out in the first encoding the request's
     `Accept-Encoding` allows of zstd, then Brotli, then gzip, at Cloudflare's on-the-fly levels (zstd 3,
     Brotli 4, gzip 6: byte for byte what docs.nu sent for the same chunks, 2026-12-03), else as it is. Text, HTML,
     JavaScript, CSS, JSON, SVG, WebAssembly and icons are compressed; fonts, images and other binaries go as they
     are. So a throttled open carries the bytes a person's browser does;
   - simulate a deploy for the stale build specs: `POST /__e2e/deploy` swaps in a copy of the
     build whose chunk files all carry new names (every reference rewritten, a name the page's
     data splits across two of its `self.__next_f.push` strings included:
     `scripts/e2e-deploy-rewrite.mjs`), and
     `POST /__e2e/assets-out-of-cache` serves build assets `no-store` until then, so the browser
     keeps a page but not its chunks. Both hold only for the browser context that asked (a cookie
     each, `e2e-deploy` and `e2e-assets-out-of-cache`, which `page.request` shares with its page):
     the suite runs in parallel, and the tests beside it keep the build they loaded.
3. **marketing**: `apps/marketing/out` on its own port (`E2E_MARKETING_PORT`, default `3013`),
   since marketing owns `/` in production.

The stack also runs the editor alone beside a running one (`E2E_LIVE_ONLY`,
`E2E_LIVE_PORT`, `E2E_API_PORT`) and can pose as a deployment without an AI
key (`E2E_NO_AI`) or with its AI budget spent (`E2E_AI_BUDGET_SPENT`); see
[Local development](../../development/local-development.md).

### The api worker

The api runs on Miniflare directly, not under `wrangler dev`. `wrangler dev` puts a proxy in front of the worker
that forwards each request over a kept-alive connection, which the worker's side closes after 5 s idle; a request
written into it as it closes fails, and the proxy resends only a GET or a HEAD. A POST lost that way failed a spec
at random: a new document's create never landed, and the spec waited out its timeout on the editor
([cloudflare/workers-sdk#14641](https://github.com/cloudflare/workers-sdk/issues/14641)). Without the proxy, the
stack's requests reach workerd's own socket, and workerd reaches the worker in process.

- The worker is bundled as a deploy bundles it (`wrangler deploy --dry-run`), and its modules are listed from the
  bundle by wrangler's module rules (`apps/api/scripts/bundle-modules.ts`).
- Its bindings are the ones wrangler derives from `apps/api/wrangler.toml` and `.dev.vars`; `--var NAME:value`
  sets a var, as `wrangler dev --var` does.
- It is named and persisted as `wrangler dev` names and persists it (`apps/api/.wrangler/state/v3`), so the
  migrations `db:migrate:local` applies are the ones it reads.
- Miniflare is the one wrangler itself depends on, loaded through wrangler, so the two never drift apart.
- Each request is logged (`[mf:info] POST /api/documents 201 Created (12ms)`), as `wrangler dev` logged it.
- The live server's proxy opens a connection per request rather than keeping one alive, so it cannot meet the same
  race on its own hop.

Locally the same `playwright.config.ts` sets `reuseExistingServer`, so a
developer with `pnpm dev` already running (live :4002 + api :8787) runs
`pnpm --filter @livedoc/live test:e2e` against that stack with no
extra boot.

## Where the stack listens and what it serves

- The stack's own servers (the editor's and marketing's) and its api worker listen on `127.0.0.1` alone.
- No other device reaches them, and no setting opens them to the network.
- The editor's and marketing's servers answer a request, or a WebSocket, only under a loopback name.
- A loopback name is `localhost`, an address in `127.0.0.0/8` or `[::1]`, with any port; any other `Host` gets a 403.
- They serve files of the built sites only: a request is decoded once, and the file it names is judged by its real path.
- A path that leaves the site's folder, by `..` in any spelling or through a link, is answered as a missing file.
- A path that does not decode, or that holds a NUL, gets a 400, and the stack keeps running.
- Every refusal is logged with what was asked for.
- `scripts/loopback-server.mjs` holds these rules, for every script of the repository that serves files over HTTP.
- A guard (`apps/help/lib/local-listeners.guard.test.ts`) fails on a server that listens without a loopback address.
- It also fails on a script that makes an HTTP server of its own.

## Signed-in specs

Sign-in is the api's answer at runtime ([Auth + guest access](../014-identity/auth-and-guest-access.md)
"Deployment modes"), so the signed-in specs run against the same `out/` as the smoke suite; only their stack differs.
`E2E_SIGN_IN=1` boots it with sign-in on, as docs.nu runs it: the test-only `BETTER_AUTH_SECRET`, email codes as
the one method with `EMAIL_OUTBOX=1` (nothing is sent; each message waits in `GET /api/preview/outbox?to=<email>`), and
`APP_BASE_URL` on the live origin (`http://localhost:<live port>`), so better-auth's `Origin` check and its cookies
match the pages under test. There is no stand-in for sign-in and no special build.

Each spec signs in for real (`apps/live/e2e/account/sign-in.ts`): `signIn(context, { baseURL, name })` asks for a code
(`POST /api/auth/email-otp/send-verification-otp`), reads it from the outbox and signs in
(`POST /api/auth/sign-in/email-otp`, with `Origin`), so the session cookie lands in the browser context and every page
it opens is signed in. It returns the account's id and email, its session token (`GET /api/auth/token`) for seeding
through the api as `Authorization: Bearer`, `update` for its name or picture (`POST /api/auth/update-user`; a
picture is better-auth's `user.image` on Google's picture host, whose requests the spec answers itself,
`e2e/account/pictures.ts`), and `enter` to sign another context in on the same session. Every account takes a fresh
address, since parallel tests share the stack's one D1 and it outlives a run, so two or three accounts can collaborate in
one document as real verified people to the api and the realtime room. Sign-up, sign-out, deleting the account and a
guest's documents moving in on sign-in go through the pages themselves, as a person does.

The account stack offers Google too, as docs.nu does: `E2E_GOOGLE_PORT` (`:8797`) gives the api worker test Google
keys and `GOOGLE_OAUTH_BASE_URL` on that port, where `e2e/account/google-sign-in.spec.ts` serves the fake Google
(`packages/fake-google`). better-auth names Google's token endpoint outright, so the worker sends calls for
`https://oauth2.googleapis.com` to that loopback origin (`apps/api/src/auth/fake-google-route.ts`, honoured only for
http on loopback). The browser's trip to Google's consent screen is answered by the spec, which agrees at once and
sends the code back to better-auth's callback. State, PKCE, the code exchange, the account made or linked and the
session cookie are all real. The fake's code exchange answers an unsigned OpenID `id_token`, as better-auth reads
Google's server-to-server answer without verifying it.

`pnpm --filter @livedoc/live test:e2e:account` sets `E2E_ACCOUNT=1`, which adds the `account` project (dark mode)
and boots that stack on its own ports (live `:3015`, api `:8788`, marketing `:3016`), so a guest stack already up on
`:4002` is never reused for it. The workbench (`test:e2e:workbench`, `:3021`) and Drive (`test:e2e:drive`, `:3023`)
runs need an account too and boot the same kind of stack on ports of their own. `e2e.yml` runs the account and
workbench projects in their own job, beside the smoke shards; Drive stays opt-in.

### Timing budgets

A spec that times the app against a budget (`*-budget.spec.ts`, such as `new-document-open-budget.spec.ts` for
[Opening at once](../013-workspace/new-document-menu.md#opening-at-once)) measures the app, not the runner: a CI runner has four CPUs, and a budget timed beside three other browsers measures
them as much as the app. In the signed-in run it is its own project, `account-budget`, which depends on `account`: it
starts once every other signed-in spec has finished, and runs its tests one at a time, so no other browser shares the
runner's CPU while it measures. `test:e2e:account` names both projects. The guest budgets are the `budget` project,
which depends on `chromium` and is never part of a smoke shard: CI runs it with `test:e2e:budget` (`--no-deps`, its
report and results under `-budget`) on shard 1's build once that shard has finished, whatever its outcome.
The office specs' budgets (`office/*-budget.spec.ts`) are the `office-budget` project, run the same way by
`test:e2e:office-budget` after Office files shard 1.
Their budgets and assertions are the specs' own; only when they run differs.

A smoke spec that guards against a held-up page never reads the time on the clock.
It asserts the order things happen in, holding back what it must not wait on (`held-sheet-engine.ts`).
Where a duration is the point, it reads the CPU time the main thread used (`main-thread-cpu.ts`).
It then records no Playwright trace, whose snapshots run on the thread it measures.

## Armed guest signatures

Every stack enforces guest signatures (above), so every spec runs as production does once armed.
The specs in `apps/live/e2e/armed/` focus on the entry paths: a first-time guest who arrives on `/` or `/new`, or opens the
Explorer first, gets a signed id before any owner-scoped call, creates a document (`201`) and sees
the canvas, and no api response is `401`. `pnpm --filter @livedoc/live test:e2e:armed` sets
`E2E_GUEST_SIG_ENFORCE=1`, which adds the `armed` project (dark mode) and boots a guest-only stack on its own
ports (live `:3017`, api `:8789`, marketing `:3018`). It reuses the live export, so `e2e.yml` runs it as a second
step of the Sites audit job, which has built it already.

## Self-hosted, every optional service off

The specs in `apps/live/e2e/self-hosted/` run against the stack a self-host gets when it sets up nothing optional
([Self-hosting](../../operations/self-hosting.md)): no R2 bucket (`IMAGES`, `FILES`, `BUG_SCREENSHOTS`), no rate
limiter, no `EMAIL` binding, no AI key, telemetry off and sign-in off.

- `scripts/e2e-api.mjs --without-optional` drops those bindings from the ones wrangler derives; it logs each binding
  it dropped. The vars that would switch the rest on are unset in `wrangler.toml` already.
- `pnpm --filter @livedoc/live test:e2e:self-hosted` sets `E2E_SELF_HOSTED=1`, which adds the `self-hosted` project
  (dark mode) and boots that stack on its own ports (live `:3025`, api `:8793`, marketing `:3026`).
- It reuses the live export, so `e2e.yml` runs it as a step of the Sites audit job, after the armed specs.
- A text document there is typed, formatted, reloaded and read back; a picture uploaded, pasted or dropped keeps its
  bytes in the state and draws again after a reload; Search the web and LiveDoc gallery are dimmed; a `.docx`
  download carries the picture; and the only failing api answers are the expected `images_unavailable`
  ([Objects](../034-text-documents/objects.md) "Where the bytes live" and "Inserting").
- A spreadsheet there is typed in and worked out, kept across a reload and downloaded as `.ods`; Insert Image's
  two items are dimmed (Unavailable, its hint saying why); an import, once allowed, is `#N/A` as the server does not
  fetch; and the only failing api answers are the same `images_unavailable`
  ([Images over cells](../029-sheets/inserted-objects.md), [Imports](../029-sheets/imports.md)).
- No PDF document is kept there: New Document's PDF document row and its cards are dimmed with "This server has no
  file storage." and make nothing, as the wizard's card is; a dropped PDF is refused by name with nothing made and no
  request to file storage; `/new?kind=pdf-document` shows the error card with that reason; a canvas's add menu has
  no PDF from a file; and the only failing api answers are the same `images_unavailable`
  ([Blob store](../006-document/blob-store.md#without-object-storage),
  [New Document menu](../013-workspace/new-document-menu.md)).

## Office files

The specs in `apps/live/e2e/office/` hand a file LiveDoc wrote to LibreOffice, headless, and open what LibreOffice
saved ([Office packages](../020-import-export/office-packages.md) "Validation"): a text document typed in two browsers,
downloaded, read and saved again by LibreOffice, and opened back unchanged; and a spreadsheet's value and formula typed
in two browsers, downloaded, recalculated by LibreOffice on load (`libreOfficeConvert`'s `recalculate`) to the same values,
saved again and opened back unchanged. LibreOffice's Writer and Calc are the one thing a job apt-installs
(`libreoffice-writer-nogui`, `libreoffice-calc-nogui`), so these specs have a job of their own, running the image as root, which the
install needs; every other job keeps its no-install image. Each call to `soffice` has its own profile, so the specs
run in parallel.

- A timing budget among them runs alone, after shard 1's specs ([Timing budgets](#timing-budgets)).
- The specs run in 3 shards (`Office files shard N/3`), each installing LibreOffice and building the app; the first
  also checks the written files (about 9 minutes with its setup). One shard ran 529 specs in about 31 minutes
  (2026-12-19), past its 40-minute guard once the setup was counted, which is why they are sharded.
- Each shard's timeout is 30 minutes: a guard against a hung shard, not a budget.
- The required check is **Office files**, a job of a few seconds that needs every shard and passes only where all
  passed; a cancelled or skipped shard fails it. So adding a shard never renames the required check.
- **Open:** the job misses the gate's 5-minute wall time ([When it runs](#when-it-runs)).

## No uncaught errors

The suite's standing assertion is that a flow produces **no uncaught
exception, unhandled rejection or `console.error`** on the page, the class the
pan-loop bug was in. The per-test UI checks are the vehicle that drives the
code paths; this is the alarm.

`apps/live/e2e/fixtures.ts` exports a `test` extended with a **`pageErrors`**
fixture, which collects every `pageerror` and `console.error` the page raises,
minus known benign noise (a favicon or manifest 404, dev-server Fast Refresh
chatter, Chromium's generic "Failed to load resource" line, and the blocked
model fetches of the photo tests). A test that takes `pageErrors` ends with
**`expectNoPageErrors(pageErrors)`**, which fails naming what leaked. A Trusted Types violation is one of them:
the page logs `[trusted-types] violation` as an error ([Trusted Types](../016-platform/trusted-types.md)).

The same `test` sets the editor's debug flag (`livedoc:debug` = `*`) on its browser
context before any page loads, so the production build the suite drives writes its trace lines
([Console logging](console-logging.md)) and a spec may wait for one (`[drive-mirror] pass-end`).
A spec that opens its own context with `browser.newContext()` sets it there with
`enableDebugLogs(context)`.

## Keyboard on every platform

The suite runs where a contributor runs it, macOS included. A shortcut a spec presses names the
platform's modifier: paste, undo, redo and select-all press **`ControlOrMeta`** (Meta on macOS, where
Control+V pastes nothing), never a bare `Control`. A spec that opens a control's context menu from the
keyboard calls **`openContextMenuFromKeyboard(target)`** from `fixtures.ts`: it focuses the control and
presses Shift+F10 where Chromium turns that key into a `contextmenu` event (Windows, Linux), and sends the
event itself on macOS, which has no such key. A control whose own key handler answers Shift+F10 (a
Quick Style swatch) is pressed directly, since that handler is what the spec proves.

## What the suite asserts

One spec file per feature, each linking the spec it proves:

| File                            | What only a browser can show                                                                                                                                                                                                                                                                                                                                                                  | Spec                                                                                                                                                   |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `smoke.spec.ts`                 | `/new` renders the wizard; `/explorer` renders for a guest; create a blank diagram, add a shape, label it, and it survives a reload; a template-created event-storming board is still a board after a reload; a note dropped or moved between two notes stays between them; on a phone, the Session strip keeps Undo on screen and opens the Timer on top                                     | this spec, [Event storming](../021-event-storming/event-storming.md), [Canvas accessibility](../004-interface-design/canvas-accessibility.md)          |
| `save-failure.spec.ts`          | an autosave refused as unauthenticated says so, then the next edit saves again                                                                                                                                                                                                                                                                                                                | [Per-tab storage](../006-document/per-tab-storage.md)                                                                                                  |
| `trash.spec.ts`                 | delete, find it in Settings › Trash, restore it; the deleted card; permanent delete and Empty Trash; an open editor, or one refused its room, is told                                                                                                                                                                                                                                         | [Trash](../013-workspace/trash.md)                                                                                                                     |
| `article-paste.spec.ts`         | a rich paste into an article keeps its text and bold and italic, with no Trusted Types refusal                                                                                                                                                                                                                                                                                                | [Trusted Types](../016-platform/trusted-types.md)                                                                                                      |
| `realtime-peers.spec.ts`        | an owner and an edit-link visitor see each other, edit live, keep both people's edits across a reload, and the visitor's walking avatar shows                                                                                                                                                                                                                                                 | [Realtime conflict resolution](../012-collaboration/realtime-conflict-resolution.md), [Avatar mode](../008-canvas/avatar-mode.md)                      |
| `realtime-same-element.spec.ts` | two peers dragging the same element at once end on the same position on both screens                                                                                                                                                                                                                                                                                                          | [Realtime conflict resolution](../012-collaboration/realtime-conflict-resolution.md)                                                                   |
| `tab-scoped-share.spec.ts`      | a tab-scoped link opens its tab and nothing else; the owner is never scoped                                                                                                                                                                                                                                                                                                                   | [Tab-scoped share links](../013-workspace/tab-scoped-share-links.md)                                                                                   |
| `presentation-mode.spec.ts`     | a seeded two-slide deck presents slide by slide, and leaving puts the view back exactly where it was                                                                                                                                                                                                                                                                                          | [Presentation mode](../012-collaboration/presentation-mode.md)                                                                                         |
| `event-storming.spec.ts`        | timeline lanes snap a dragged note without moving anything else; a dragged note takes the slot two events suggest; an ordinary diagram has no lanes; the next-note button; pasting notes into an open note; the armed note tile                                                                                                                                                               | [Event storming](../021-event-storming/event-storming.md)                                                                                              |
| `event-storming-lanes.spec.ts`  | a dragged workshop note lands on a lane (Cmd/Ctrl leaves it free); arrow keys move a note a whole lane; duplicate and paste stagger along the lane; an older board is lined up once, with undo; a new board starts settled                                                                                                                                                                    | [Event storming](../021-event-storming/event-storming.md)                                                                                              |
| `photo-import.spec.ts`          | a wall photo becomes draft notes of the right kinds and places, with a stubbed reader: review overlay, drawn and edited boxes, Add as one undo step, Discard, a draft surviving a reload, zoom, pan and pinch keeping boxes on their stickies, ground-truth export, the no-paper and spent-budget paths                                                                                       | [Event storming](../021-event-storming/event-storming.md) (photo import)                                                                               |
| `photo-model.spec.ts`           | the boundary model runs in a Web Worker on weights the app serves; when it cannot load, the classical detector finds the notes alone; flat and photographed walls both survive the hybrid                                                                                                                                                                                                     | [Event storming](../021-event-storming/event-storming.md) (photo import)                                                                               |
| `import-images.spec.ts`         | an Excalidraw scene's images land in the gallery; a full gallery leaves placeholders; a PNG with an embedded scene imports; WebP is stored via the WASM encoder without canvas WebP                                                                                                                                                                                                           | [Import image pipeline](../020-import-export/import-image-pipeline.md), [Excalidraw import & export](../020-import-export/excalidraw-import-export.md) |
| `arrow-labels.spec.ts`          | a label sits on its broken-open line; double-clicks edit rather than bend; Shift+Enter and Enter; blank lines keep their height                                                                                                                                                                                                                                                               | [Arrow labels](../008-canvas/arrow-labels.md), [Arrow bending](../008-canvas/arrow-bending.md)                                                         |
| `actor-name-anchors.spec.ts`    | a named actor’s lines start under its name, never inside it                                                                                                                                                                                                                                                                                                                                   | [Arrow anchors](../008-canvas/arrow-anchors.md)                                                                                                        |
| `arrow-rebind.spec.ts`          | arrows re-anchor live while dragging, keep a quarter point on the new side, and the Settings switch turns it off                                                                                                                                                                                                                                                                              | [Arrow anchors](../008-canvas/arrow-anchors.md)                                                                                                        |
| `grips-on-top.spec.ts`          | a selected element's resize handles and an arrow's end grips are the topmost thing at their centres, whatever the element's rotation, opacity or animation and whatever is drawn over it                                                                                                                                                                                                      | [Canvas and palette](../008-canvas/canvas-and-palette.md) (Resize)                                                                                     |
| `viewport-on-add.spec.ts`       | the first element dropped on an empty tab stays where it was dropped; a reloaded tab is framed on its content                                                                                                                                                                                                                                                                                 | [Canvas and palette](../008-canvas/canvas-and-palette.md)                                                                                              |
| `palette-open-still.spec.ts`    | a blank board opens at 1280 and 1440 with no layout shift in the palette strip or its tray, while the Start Tour button joins the top line and the strip refits to it; an article opens with its strip as wide as its docked formatting                                                                                                                                                       | [Toolbar layout](../007-editor/toolbar-layout.md#motion), [Web performance](../016-platform/web-performance.md)                                        |
| `palette-drag.spec.ts`          | a tile in a category's More popover on the Toolbar strip drags onto the canvas, whatever its catalogue: a shape, and a line icon and a sticker found by their own catalogue's search                                                                                                                                                                                                          | [Palette drag ghost](../010-palette/palette-drag-ghost.md), [Toolbar layout](../007-editor/toolbar-layout.md)                                          |
| `quick-style-panel.spec.ts`     | one-click styles, the left-edge placement, swatch targets, and custom swatch overrides                                                                                                                                                                                                                                                                                                        | [Quick style panel](../008-canvas/quick-style-panel.md)                                                                                                |
| `multicolour-theme.spec.ts`     | Rainbow gives each limb of a mind map its own palette colour                                                                                                                                                                                                                                                                                                                                  | [Multi-colour themes](../011-theme/multicolour-themes.md)                                                                                              |
| `appearance.spec.ts`            | the appearance opens on the device setting and cycles, never writes to the document, tells Dark Reader to stand down, and is remembered before first paint                                                                                                                                                                                                                                    | [Live app](../007-editor/live-app.md)                                                                                                                  |
| `power-user-mode.spec.ts`       | the role pill toggles a read-only preview; Minimal chrome hides words; switching off restores untouched settings                                                                                                                                                                                                                                                                              | [Power user mode](../007-editor/power-user-mode.md)                                                                                                    |
| `settings-memory.spec.ts`       | Settings reopens on the last category and row, across a resize and deep inside a tall row                                                                                                                                                                                                                                                                                                     | [User preferences](../007-editor/user-preferences.md)                                                                                                  |
| `hints.spec.ts`                 | a palette tile's tooltip after a 500 ms hover, at once on focus, Escape, pointer onto it; hover cards                                                                                                                                                                                                                                                                                         | [Tooltips, hover cards and popovers](../004-interface-design/tooltips-hover-cards-popovers.md)                                                         |
| `icon-weight.spec.ts`           | icons draw regular by default and bold once chosen, across a reload; chrome glyphs keep the house weight in on-screen px                                                                                                                                                                                                                                                                      | [Iconography](../004-interface-design/iconography.md)                                                                                                  |
| `scrollbars.spec.ts`            | every scrolling surface is in-theme, per colour scheme                                                                                                                                                                                                                                                                                                                                        | [Scrollbars](../004-interface-design/scrollbars.md)                                                                                                    |
| `motion-budget.spec.ts`         | every chrome animation (menus, dropdowns, context menu, Settings, Search) settles within 250ms, delay included; under reduced motion each is instant                                                                                                                                                                                                                                          | [Motion](../004-interface-design/motion.md)                                                                                                            |
| `contrast-audit.spec.ts`        | dark mode, on the wizard, the editor with its panels and dialogs, the Join dialog and the Explorer: every visible text node meets WCAG AA (4.5:1, or 3:1 for large text) against the background actually painted under it; no allow-list, and what cannot be measured honestly (glyphs under 6px, disabled controls, hidden text, filtered art, text over an image) is reported, never failed | [Colour scheme](../004-interface-design/color-scheme.md#accessibility)                                                                                 |
| `optical-audit.spec.ts`         | dark mode at 4x, on the wizard, the editor and its dialogs, the Join dialog and the Explorer: every glyph in a small painted shape sits within 0.5px of its centre and stacked actions share one baseline; each failure names the shape, the offset and why it was held to centring                                                                                                           | [Optical alignment](../004-interface-design/optical-alignment.md)                                                                                      |
| `optical-audit-sites.spec.ts`   | the same audit on the help centre, the telemetry dashboard and the marketing site                                                                                                                                                                                                                                                                                                             | [Optical alignment](../004-interface-design/optical-alignment.md)                                                                                      |
| `optical-clip.spec.ts`          | a trimmed label that also truncates keeps its descenders, proven in pixels across the label's own columns                                                                                                                                                                                                                                                                                     | [Optical alignment](../004-interface-design/optical-alignment.md)                                                                                      |
| `shape-stroke-inside.spec.ts`   | every shape drawn to its box edge paints no stroke outside it, in pixels                                                                                                                                                                                                                                                                                                                      | [Canvas and palette](../008-canvas/canvas-and-palette.md)                                                                                              |
| `undo-selection.spec.ts`        | in Sketch and Structured: undo brings back a selection a click off cleared, undo of a delete selects what returns, and a click off keeps redo                                                                                                                                                                                                                                                 |
| `split-view-overlays.spec.ts`   | a Sketch tab in the right pane of a split, at 1.25x: the selection box traces the drag and selects what it covers                                                                                                                                                                                                                                                                             |
| `pen-palm.spec.ts`              | a tablet in Sketch: a hovering pen never moves the view, a palm beside a pen neither pans nor draws, a finger pans once the pen is gone                                                                                                                                                                                                                                                       |
| `plan-sheet.spec.ts`            | a Sheet tab takes a formula, works it out, keeps it as typed, and fills the tab                                                                                                                                                                                                                                                                                                               | [Sheet](../029-sheets/sheet.md)                                                                                                                        |
| `plan-sheet-row-fit.spec.ts`    | a wrapping cell grows its row as it is typed into; a row dragged to a size keeps it and cuts its text off; Fit to Data hands it back; no automatic row cuts a line off; a line is drawn no wider than the room it was broken for                                                                                                                                                              | [Sheet](../029-sheets/sheet.md#row-height)                                                                                                             |

A new browser-risky feature adds one focused spec file here (or a case in the
file of the feature it extends), linked from its own spec; depth stays in unit
tests where it's cheap.

## Layout

- `apps/live/playwright.config.ts`: the `chromium` and `sites` projects (plus the opt-in ones),
  `webServer` → `scripts/e2e-stack.mjs`, `reuseExistingServer` locally.
- `apps/live/e2e/*.spec.ts`: the spec files above. Playwright collects only `.spec.ts` (`testMatch`); a
  `.test.ts` beside them is a Vitest unit test of a pure helper (`optical-snap.test.ts`, `perf/*.test.ts`),
  which `vitest.config.ts` runs and Playwright never loads.
- `apps/live/e2e/fixtures.ts`: the `test` with its `pageErrors` fixture, `expectNoPageErrors`, and the
  shared flows (`startBlankDocument`, `startTemplateDocument`, `startEventStormingRow`, `seedTab`,
  `createInMode`, `settledBox`, `paletteTile`). `startTemplateDocument` exists because the blank helper skips the
  wizard's category step and so never exercises template creation.
- `apps/live/e2e/fixtures/`: drawn wall photos for the photo import; `audit-screens.ts`, `contrast.ts`,
  `optical.ts` and `optical-discover.ts`: the screens and measurements the dark-mode audits share.
- `apps/live/e2e/held-sheet-engine.ts` and `main-thread-cpu.ts`: the sheet engine's answers held back, and the main
  thread's longest task in CPU time ([Timing budgets](#timing-budgets)).
- `scripts/e2e-stack.mjs`: the stack boot + static serve (live, help, telemetry, marketing).
- `.github/workflows/e2e.yml`: the sharded workflow, run on every pull request;
  `.github/actions/e2e-setup/`: the setup its jobs share (pnpm, Node, install, image check).
- `test:e2e`, `test:e2e:smoke`, `test:e2e:sites`, `test:e2e:account`, `test:e2e:armed`, `test:e2e:self-hosted`,
  `test:e2e:workbench` and `test:e2e:drive` scripts in `apps/live/package.json`.
- `apps/live/e2e/account/`: the real sign-in (`sign-in.ts`), Google-hosted pictures (`pictures.ts`) and the signed-in
  specs.

Playwright is an `apps/live` dev dependency; it is **not** wired into
`pnpm test` / `turbo run test` (that stays the fast unit gate), so
`e2e.yml` is the only thing that runs it in CI.
