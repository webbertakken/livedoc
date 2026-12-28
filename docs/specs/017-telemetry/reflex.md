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
| known sentences | which of the sentences of browsers, React and packers an error said                    |

- Visits are counted, and visitors are not: that needs a cookie, and counting sets none (default).
- `Page·View` stays with our own events, for a visit tells its pages by itself.

## Never told

- No name, no id, no address of a person, and no word that somebody typed.
- The address of a document or a form is a secret: only the pattern of a page is ever told.
- An error whose sentence is not known is told without a word of it.
- `apps/live/lib/reflex-privacy.test.ts` reads the requests themselves and proves all three.

## The words

- Reflex takes only what is in the words that it was handed; one other word loses the whole message.
- `packages/telemetry-client/src/reflex/words.ts` writes them, for the pages and for the release alike.
- The pages are read off the folders of each app (`packages/next-config/pages.js`), so nobody keeps a list.
- A deploy hands them over before it goes live (`scripts/hand-over-to-reflex.mts`).
- When Reflex is away the deploy goes on, with a warning in its log.

## Lines of our code

- A build that tells Reflex makes source maps, and any other build makes none.
- Before a deploy goes live its maps go to Reflex, without the code in them, and are taken out of what is served.
- So an error of a visitor leads to a line such as `apps/live/lib/a.ts:42` in the commit that was live.
- The editor's first scripts get [one line in front](../016-platform/web-performance.md), and their maps move along.

## The small address

- The pages talk to `/api/reflex` alone, and never to Reflex.
- The api worker answers it before anything else runs: no identity, no database, no write limit.
- It passes on what a page told, and neither the visitor's address nor any header.
- It refuses pages of other sites and takes 60 requests a minute from one address.
- It leaves out robots that say so; a browser that a program steers tells itself that it is a test.
- `REFLEX_SITE_KEY`, a secret of the api worker, lets it send for many visitors.

## On the page

- The part on every page hears errors from the start and loads the rest once the page is idle, two seconds at the latest.
- Somebody who leaves before that is not counted as a visit.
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
