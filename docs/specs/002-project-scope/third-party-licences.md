# Third-party licences

LiveDoc is MIT, and every app it deploys carries other people's open-source work. The licences
of that work (MIT, BSD, ISC, Apache-2.0 and the rest) ask for their copyright and licence text to
travel with every copy, and our production bundles strip the comments that would otherwise carry
them. So LiveDoc publishes one **licences page**, generated at build time from what each app
actually ships, and links it from every public footer and from the editor.

## What counts as shipped

A **work** is a piece of third-party material with its own licence: an npm package, a work vendored
inside a package, or a work compiled into a binary asset. The page lists exactly the works that
reach a deployed artefact, and nothing else.

- **Bundle truth.** What ships is read from the bundler, not inferred from `package.json`. The
  static apps (live, marketing, help, telemetry) are analysed with Next's `experimental-analyze`
  (Turbopack), and only the modules it places in client output count: a static export has no server
  at runtime, so server chunks never leave the build. The workers (api, mcp, router) are bundled
  with `wrangler deploy --dry-run --metafile`, and every module in the metafile counts.
- **Why not the lockfile closure.** The production closure of a Next app lists its build machinery
  (sharp and its LGPL libvips, Playwright, `onnxruntime-node`, the MDX toolchain) as if it shipped.
  Publishing that would claim obligations we do not have and bury the ones we do.
- **Versions.** A work's version is its installed `package.json` version, cross-checked against the
  pnpm store path it was bundled from; the store path is the lockfile's resolution, so the page
  always names the locked version.
- **Distributed apps carry their own notices.** The CLI (`apps/cli`) is published as a package, not
  deployed; its bundle ships its own `THIRD_PARTY_LICENSES` beside the code, generated from its
  esbuild metafile ([CLI](../015-api/cli.md)), so the page leaves it out.
  `DISTRIBUTED_APPS` names it, so every directory in `apps/` is still accounted for.
- **First-party code is not listed.** The `@livedoc/*` workspaces are this repo, under its MIT
  licence.
- **Vendored works.** A directory inside a package that carries its own `package.json` name and its
  own licence file is a separate work. Next vendors React, React DOM, the scheduler and a few
  polyfills this way; each is listed by its directory name, "bundled in next".
- **Embedded works.** A bundler sees JavaScript, not what is compiled into a WebAssembly binary or
  a font. Every emitted binary asset (`.wasm`, `.ttf`, `.otf`, `.woff`, `.woff2`, the spelling's `.aff` and `.dic`,
  text recognition's gzipped trained data `.gz`) must match at least
  one entry of the reviewed **embedded-works table**, which names the libraries inside it with their
  own licence texts: XNNPACK and its helpers plus the Emscripten runtime inside the TensorFlow.js
  WASM backend, ONNX Runtime's third-party notices inside its WASM, libwebp inside `@jsquash/webp`,
  resvg and tiny-skia inside `@resvg/resvg-wasm`, PDFium and the ten works its build links (FreeType, OpenJPEG,
  libjpeg-turbo, libpng, zlib, Little CMS, Anti-Grain Geometry, ICU, Abseil and fast_float) inside `@embedpdf/pdfium`,
  Tesseract and the eight works tesseract.js-core links (Leptonica, libjpeg, GIFLIB, libpng, LibTIFF, libwebp, zlib and
  OpenLibm) inside its WebAssembly, and tessdata_best's trained data (`recognition-works.ts`), the Inter font inside the mcp worker, the Caveat
  subset the marketing hero writes in, and the document fonts the editor serves from their Fontsource
  packages (`document-font-works.ts`, one row and licence text per family). The same
  table covers material vendored into our own source (Lucide and Feather icon geometry, draw.io's
  view geometry ported into the draw.io importer, the Unicode Character Database's names and blocks generated into
  the special characters catalogue, Emojibase's emoji data generated into the emoji catalogue), triggered by the first-party source file that
  carries it being bundled.

## Licence texts

- A work's texts are its licence files: the files at its root named `LICENSE`, `LICENCE`,
  `COPYING`, `NOTICE`, `COPYRIGHT` or `ThirdPartyNotices` (any case, any extension or suffix). Every
  one of them is published, so an Apache-2.0 package's `NOTICE` travels with its licence.
- **A work with no licence text fails the build**, naming the package and version. The fix is never
  to omit it: an **override** supplies the upstream text, committed to the repo with its source URL
  (pinned to a tag or commit) and a checksum, keyed to the exact package version so an upgrade asks
  for review again. Today ten packages need one: five TensorFlow.js packages, two ONNX Runtime
  packages, seedrandom, saxes and `@resvg/resvg-wasm`.
- **Licence id.** The `license` field of the work's `package.json`, as an SPDX expression. When it is
  absent, the id is recognised from the text (MIT, ISC, BSD-2-Clause, BSD-3-Clause, Apache-2.0);
  text that is not recognised fails the build.
- **Allowed licences.** A shipped work's licence id must be in the reviewed allowlist of permissive
  and weak-copyleft licences. An `UNLICENSED` package, a strong copyleft licence or anything new
  fails the build, so adding one is a decision somebody makes, not something a dependency bump does.
- A table entry (override or embedded work) that matches nothing in a build is reported, not fatal:
  an entry may land ahead of the dependency it serves (libwebp's entry precedes PR #176's encoder).

## The page

- **One page, at `/about/licences`,** served by marketing (which already answers every path no other app
  claims). One page rather than one per app: most works ship in several apps, the router serves them
  all under one origin, and a visitor looking for "what is in LiveDoc" should not need to know
  the app boundaries. Each entry names the apps that ship it.
- **Two sections.** "In your browser" lists the works sent to people's browsers by the editor, the
  website, the help centre and the telemetry dashboard. "On our servers" lists the works bundled
  into the api, MCP and router workers; they run on Cloudflare, not on anyone's device, and are
  listed in full all the same. Each section's intro names its apps from the same list the page is
  built from, so it never falls behind when an app is added. A work shipped on both sides appears in both, with each side's apps.
- **Entries are collapsed.** Each is a native disclosure showing the name, version, licence id and
  apps; opening it loads its texts. A vendored or embedded work also says what carries it. The
  disclosure marker is the platform's own, so no chevron is drawn once per entry.
- **Texts load lazily** from static plain-text files deduplicated by content (dozens of packages
  share an identical Apache-2.0 text), so the page's HTML holds no licence text at all. The page
  weighs about 174 KB (20 KB compressed) for 54 works, half the landing page; a static export ships
  each entry twice (HTML and its React payload), so the entries use short classes and a build-time
  budget keeps texts from ever being inlined. Every text
  also has a direct "Plain text" link, which works without JavaScript.
- **Zero layout shift.** A text's box has a fixed height computed at build time from its line count
  (capped, then it scrolls), so loading, failing or finishing never moves anything. The summary row
  never moves when an entry opens.
- **Accessible.** WCAG 2.2 AA: native `details`/`summary` for keyboard and screen readers, a visible
  focus ring, each scrollable text box focusable and labelled, AA contrast in light and dark.
- **Links.** The shared site footer (marketing, help centre, telemetry) links "Licences". In the
  editor, the Explorer panel's ⋯ menu has a "Licences" row beside GitHub, opening the page in a new
  tab like GitHub does.

## Keeping it current

- The page is regenerated on every marketing build, locally, in CI and in the deploy workflow alike,
  from a clean analysis each time. Nothing generated is committed.
- The marketing build runs after every other app's build. Next's analyzer uses an app's Turbopack
  build cache whatever output directory it is given, and beside that app's own build the two
  processes corrupt it, so the two never run at once.
- The generator's logic is unit-tested with synthetic analyzer and metafile data; the CI build runs
  it for real, so a Next or wrangler change that breaks the analysis fails CI with a named error.
- A post-build check fails the marketing build if the page, any referenced text or the HTML budget
  is off.
- A new app directory that the generator does not know about fails its tests.

## Limits

- The analyzer is an experimental Next CLI with an undocumented format. The generator reads it
  strictly and fails loudly when it changes; it never guesses.
- An embedded-works entry names the libraries the upstream build declares (its build manifest or its
  own notices file). Rust crates inside resvg's WASM beyond resvg and tiny-skia are not enumerated;
  it runs only in our mcp worker.
- `THIRD_PARTY_NOTICES.md` at the repo root stays the notice for material vendored into the source
  tree (Lucide, Feather, draw.io, Unicode, Emojibase); the page is the notice for what the deployed apps carry.

## Related

- [Open source + distribution](open-source-and-business-model.md)
- [Router app](../016-platform/router-app.md)
- [Folders](../013-workspace/folders.md) (the Explorer ⋯ menu)

## Defaults

Each default below was applied where this spec is silent or qualitative, and holds until a human confirms it.
The code cites each by its id.

- **D1** How tall a text box is before it scrolls: 24 lines: the opening of every common licence, including Apache-2.0's
  first section, fits (default).
- **D2** The text box's type: `text-xs leading-5` monospace, so a line is exactly 1.25rem and the height is computable
  at build time (default).
- **D3** How texts are named: First 16 hex of the sha256 of the normalised text (default).
- **D4** Entry order: By name, case-insensitive (`en`), then version (default).
- **D5** A vendored work's name: Its directory name (with `@scope/`), which is the name Next vendors it under (default).
- **D6** A vendored work's version when it has none: `bundled in <parent> <parent version>` (default).
- **D7** Label of a text: Its file name; an override's label names the upstream and version (default).
- **D8** Which package links are shown: `homepage`, else `repository` (string, shorthand or `{ url }`), only when it
  resolves to `https:` (default).
- **D9** Opening the page from the editor: A new tab, as the neighbouring GitHub row does, so an open document stays put
  (default).
- **D10** What "permissive and weak-copyleft" admits: The twenty-two ids in `LICENCE_ALLOWLIST`: today's shipped licences
  plus common permissive peers (default). Four joined with the PDF engine's reader, each permissive and each the
  licence of a work compiled into it: `FTL` (FreeType), `IJG` (libjpeg-turbo), `libpng-2.0` (libpng) and
  `Unicode-3.0` (ICU). Two joined with the English spelling dictionaries, ruled by Webber on 2026-11-30, which
  SPDX does not list: `LicenseRef-SCOWL` (SCOWL's word lists) and `LicenseRef-Ispell` (Ispell's affix file).
  Two joined with text recognition's engine (tesseract.js-core), each permissive with its notice kept, awaiting
  Webber's ruling `(default)`: `libtiff` (LibTIFF) and `SunPro` (FDLIBM, inside OpenLibm).
- **D11** Parallel or sequential analysis: Sequential: deterministic logs, bounded memory beside turbo's own parallel
  builds (default).
- **D12** Footer placement: In the footer's Legal column, last (default).
- **D13** Sitemap weight: Priority 0.2, monthly: a transparency page, not a destination (default).
- **D14** The HTML budget: 1.5x the page as first measured, per work listed (173.5 KB for 54 works: 4,820 bytes a work),
  so the budget grows with the dependencies; inlined texts are refused by fingerprint, not by size (default).
- **D15** The page's header calls to action: The shared header without a landing-funnel surface: a transparency page is
  not a funnel step, so its CTAs carry no `via` (default).
- **D16** The entry's disclosure affordance: The native `summary` marker, coloured: no second drawing of a chevron, no
  rotation to animate, no bytes per entry (default).
