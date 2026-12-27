# Processor time

A Worker is billed for the time its processor works, 2 cents for a million milliseconds, and a request without an
account can make it work.
So what one request may cost has an end, and what a request costs grows in step with what it is asked about.

## What a request may take

- Every Worker with code of its own sets `[limits] cpu_ms` in its `wrangler.toml`; without it Cloudflare's 30 seconds
  hold. A request past it is stopped by Cloudflare and answered with an error.
- The number is taken from the slowest request Cloudflare counted in 30 days, with at least a third of room above it.
  Read it from the GraphQL Analytics API: `workersInvocationsAdaptive` (`max.cpuTime`) for a Worker and
  `durableObjectsInvocationsAdaptiveGroups` (`quantiles.cpuTimeP999`) for the rooms.

| Worker       | Slowest in 30 days                    | `cpu_ms`         |
| ------------ | ------------------------------------- | ---------------- |
| `api`        | 11.3 s, in a room                     | 15,000 (default) |
| `mcp`        | 1.5 s, a preview                      | 5,000 (default)  |
| `live`       | 6 ms                                  | 1,000 (default)  |
| `pdf-reader` | 6 s, a book of 1,000 pages read whole | 25,000 (default) |
| `router`     | 11 ms                                 | 1,000 (default)  |

- The PDF reader is a Worker of the api's own ([Where the engine
  runs](../035-pdf-documents/performance.md#where-the-engine-runs)), its number measured on the developer workstation.
- The ceiling is the last line, not the fix. A route that comes near it is mended at its cause.

## What work may grow with

- Work grows in step with what a request is about, never with its square. A question asked for each element about the
  others goes through a tree of boxes (`rect-tree.ts`), and a text is walked once, not once for each of its lines.
- What a request makes has an end that is reached **while** it is made: a drawing
  ([A drawing has an end](../006-document/document-snapshots.md#a-drawing-has-an-end)), a lint report
  ([LN41](../024-agents/diagram-lint.md)), a workbook's formulas
  ([On a server](../029-sheets/performance.md#on-a-server)), the pages of a PDF read for an agent
  ([Agents](../035-pdf-documents/agents.md)).
- A limit on one part is none on the whole: a thousand formulas, each inside its own budget, took a minute.
- What a file asks for is counted before anything reads it, where its size does not tell
  ([What a file asks for](../035-pdf-documents/performance.md#what-a-file-asks-for)).
- What was made for one reader is kept for the next, while nothing has changed
  ([Drawn once](../006-document/document-snapshots.md#drawn-once)).
- Each of these is held by a test that measures the largest content allowed, in processor time and never in seconds on
  a clock.
