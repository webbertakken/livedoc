# Reflex

Reflex counts visits and gathers what goes wrong, without knowing who anybody is, and hands the repair to agents.
It is Webber's own open source counter: [webbertakken/reflex](https://github.com/webbertakken/reflex).
docs.nu tells it something beside its [own events](telemetry.md), which stay as they are.

## Who tells it

- Only docs.nu does: its deploys take `REFLEX_URL` from the [hosted profile](../016-platform/deployment.md).
- A self-host, a fork, a pull request's preview and a developer's machine tell it nothing.
- The version that a page tells is the full SHA of the commit on `main` that is live.
- What it counts is for the makers alone; the public [dashboard](telemetry.md#dashboard-app-appstelemetry) reads D1.

## What is told

| What            | How                                                                                    |
| --------------- | -------------------------------------------------------------------------------------- |
| visits          | one when a page of docs.nu is opened from elsewhere                                    |
| pages, parts    | the page by its pattern, such as `/document/[id]`, and its first folder                |
| uncaught errors | the part, the page, the browser with its version, and the line of our code             |
| caught errors   | an editor area that failed to render, a page that failed as a whole, a load that threw |
| known sentences | which sentence of browsers, React, packers or our own api client an error said         |
| events          | every event that a page or a Worker tells our own count, in the same words             |
| requests        | how many the api and the mcp answered                                                  |
| Worker errors   | whatever either logs as an error, with its route and the line of our code              |
| runs            | which command of the CLI ran and how it ended, after a yes or in a pipeline            |
| measurements    | how fast the canvas is, as measured every night on a board of our own                  |

- Visits are counted, and visitors are not: that needs a cookie, and counting sets none (default).
- Reflex counts an event once in each page that loads, and our own count takes each time that it happens.
  So a square added three times is three in D1 and one there.

## Events

- `packages/api-schema/src/reflex-events.ts` gives each of our events the words that Reflex takes.
- An event without a type is told with the type `Plain`, for Reflex wants a type wherever an action has some.
- `Page·View` is left out, for a visit tells its pages by itself.
- An uncaught error, a failed area and a load that threw are left out as events, for each is told as an error.
- A failed request keeps its status and what was asked, such as `Http403.SaveTab`.
  It loses the worker's own code, and a route loses the words below its resource, because neither can be listed.
- The api and the mcp tell the events that they count themselves, such as `Email·Sent·SignInCode`.
  An error of the api is left out among them, for it is told as an error.
- An item type that somebody made is `Other` in both counts, never its own name.

## Errors

- A failed request is an error as well when it is ours to repair: a status of 500 and above, or 400, 405, 415 or 422.
  Any other refusal is an answer, such as signed out, gone or too much, and is an event alone.
  So is 503, with which the api says that its database is away for now: else each request would be a problem (default).
- Its sentence is `save tab failed: [status]`, one for each request in `packages/api-schema/src/api-actions.ts`.
- A save or a load that failed without a request is told as what was thrown.

## The Workers

- The api and the mcp tell how many requests they answered, and what went wrong there, each beside the other's.
- Whatever is written with `console.error` is told: the error in it, or else the line itself, at the place that wrote it.
  So a new `catch` that logs needs nothing more, and what nothing logs is not known.
- Its step is the route, by the first word after `/api/` alone, such as `/api/documents`.
  A job on a schedule is `/schedule`, and a document's room or another Durable Object is `/room`.
- What the runtime calls on a Durable Object has nobody above it, so what that throws is told as well.
- An answer of 500 that nobody logged is an unknown error of its route.
- An outage of the database is not told: no change of our code repairs it (`apps/api/src/request-failure.ts`).
  Neither is 503.
- An error counts once, however often it is logged on its way.
- An answer of the small address is not counted, or each visit would count twice.
- The mcp logs what a tool threw, for the caller alone would hear of it. A fault of the api is the api's to tell.
- What waits goes together after five seconds, once the answer has gone. No request waits for it.
- The PDF reader tells nothing by itself: the api logs what fails there.

## The CLI

- A run of `livedoc` tells which command ran, whether it ended well, on which system, and by a person or a pipeline.
- A fault of our own is told as an error with its command and a sentence that Node is known to say.
  A usage error, a refusal of the api and a network that is away are answers, and are not.
- It tells the shared number of the repository that it runs in: many repositories have the same one, so it names none.
- Somebody at a terminal is asked once, and nothing is told before a yes. An empty answer is a no.
- A pipeline tells, and its log says so with the way to turn it off. An agent that nobody answered for tells nothing.
- It asks nothing under `--json` or `--quiet`, in a hook of git, or for `telemetry on` and `off`.
  Help and `--version` neither ask nor tell.
- Whatever turns [our own count](../015-api/cli.md#telemetry) off turns this off, and so does `REFLEX_TELEMETRY=0`.
- Only what `cli-publish.yml` publishes from our repository tells anything, and only for a command to docs.nu.
  A command to another host tells nothing, and neither does the source or a build of anybody else.
- Its commands are read off the verbs themselves (`packages/agent-verbs/src/reflex-words.ts`).
  A command that leaves stays among the words for as long as somebody runs a version that has it.
- What our own count hears of the CLI is not handed on, for each run would be told twice.

## Never told

- No name, no id, no address of a person, and no word that somebody typed.
- The address of a document or a form is a secret: only the pattern of a page is ever told.
- An error whose sentence is not known is told without a word of it.
- `apps/live/lib/reflex-privacy.test.ts` reads the requests themselves and proves all three.

## The words

- Reflex takes only what is in the words that it was handed; one other word loses the whole message.
- `packages/telemetry-client/src/reflex/words.ts` writes them, for the pages and for the release alike.
- The events are read off the code itself, by the scan that the dashboard's tests use (`apps/telemetry/app/every-event.ts`).
  Every value that a page or a Worker can send is in it, and a test fails for a list that is only sampled.
- The pages are read off the folders of each app (`packages/next-config/pages.js`), so nobody keeps a list.
- `packages/worker-reflex/src/words.ts` writes those of the Workers, for them and for the release alike.
- A deploy hands them over before it goes live (`scripts/hand-over-to-reflex.mjs`).
- When Reflex is away the deploy goes on, with a warning in its log.

## The names

- Reflex calls each event as the public [dashboard](telemetry.md#dashboard-app-appstelemetry) does.
  Its charts give their titles, their sentences and whether more is good, and its stacks are the groups.
- The stack All Visitors says that its number counts visitors, so Reflex shows that number as what LiveDoc is there for.
- An event with a sentence of its own has a name of its own as well, such as `Draw · Changed · Pen Width`.
  All others of an action share one with a blank, such as `Element · Added · [type]`.
- `apps/telemetry/app/reflex-names.ts` makes them, so a chart that is added or reworded there is so at Reflex too.
- The pages of a visit have the names of our page views, and the runs of the CLI have two of their own.
- A crash of the api has no name there, for Reflex is told of it as an error.
- A job on a schedule and a document's room have a name in `packages/worker-reflex/src/words.ts`, for a problem is called by it.
  Both say `outsideRuns`, for no request belongs to them, so Reflex says no share of the requests there.
- `changesAt` says where GitHub compares two commits, for Reflex leads there from errors that stopped.
- A deploy hands them over right after the words, and a test fails for an event without a name.

## The steps

- What has an order goes there as steps, so that its page says how many went on from each to the next.
- The Diagram tour has those of the Help tab's Tour Steps card (`apps/telemetry/app/tour-steps.ts`).
- The [landing funnel](../019-marketing/landing-funnel.md) has a page view, the editor reached and a document created.
  It goes there twice: for all public pages together, and for the landing page alone (default).
- The number of such a group is that of its first step.
- Reflex counts a step once in each page that loads.
  So somebody who goes back in the tour counts once there and twice here.
- `apps/telemetry/app/reflex-steps.ts` makes them.

## The timings

- Every metric of our [timings](timing-telemetry.md) is a timing there, with its buckets as the ranges.
- The bounds, the unit and Google's thresholds are those of `packages/api-schema/src/timing-telemetry.ts`.
- A timing of the editor is neither good nor poor there, for we have no threshold for one (default).
- It is called by what somebody did, such as `Opening a document`, with a sentence that says from where to where.
  Both stand beside the dashboard's own title in `apps/telemetry/app/catalogue/timings.ts`.
- `apps/telemetry/app/reflex-timings.ts` makes them, and a test fails for a timing event that is in no range.
- They go with the names, for each set of names takes the place of all that was handed over before.

## The measurements

- Every night the [canvas probe](../008-canvas/canvas-performance.md#over-time) measures the reference board on `main`.
- What it measured goes there as a round of 42 measurements, each with its budget and with how it is taken again.
- Reflex keeps the history of each, says since which commit one is over its budget or moved, and hands out the repair.
- `apps/live/e2e/perf/budget-round.ts` names them.
  A measurement is known by its group and its name, so another word there starts a new history.
- A branch that is measured by hand is not told (default).
- A night that Reflex does not take is red, for its history has a hole then.

## Lines of our code

- A build that tells Reflex makes source maps, and any other build makes none.
- Before a deploy goes live its maps go to Reflex, without the code in them, and are taken out of what is served.
- So an error of a visitor leads to a line such as `apps/live/lib/a.ts:42` in the commit that was live.
- The map of a Worker goes without the lines of packages, for Reflex takes 8 MB at most and the api's has 40.
- The Workers are packed under names that differ, `index.js` and `mcp-worker.js`: Reflex tells their maps apart by name.
- A failed request has the line of our own reporter, `apps/live/lib/api/error-report.ts`: its sentence says what was asked.
- The editor's first scripts get [one line in front](../016-platform/web-performance.md), and their maps move along.

## The small address

- The pages talk to `/api/reflex` alone, and never to Reflex.
- The api worker answers it before anything else runs: no identity, no database, no write limit.
- It passes on what a page told, and neither the visitor's address nor any header.
- It refuses pages of other sites and takes 60 requests a minute from one address.
- It leaves out robots that say so; a browser that a program steers tells itself that it is a test.
- `REFLEX_SITE_KEY`, a secret of the api worker and of the mcp, lets them send for many visitors.

## On the page

- The part on every page hears errors from the start and loads the rest once the page is idle, two seconds at the latest.
- Somebody who leaves before that is not counted as a visit.
- What a page has claimed with `preventDefault` is no error, before the rest has loaded as after.
- When Reflex, the small address or the lazy part is away, the page goes on as it was.
- Cloudflare's own snippet, which Trusted Types refuse by design, is kept out as in
  [our own error events](telemetry.md).

## The switch

- **Send Anonymous Usage Events** in Settings turns this off together with our own events.
- A page that opens while it is off loads nothing of this and tells nothing.
- A page that is open as it goes off tells the small address, which drops all that it still sends.
  That answer keeps one cookie, `reflex-off`, which remembers that choice and nothing else.

## Share roles

- An Editor, a Participant and a Viewer are counted alike, and none of them is told apart.
