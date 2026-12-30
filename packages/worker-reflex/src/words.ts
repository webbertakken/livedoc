// What our Workers may tell Reflex (docs/specs/017-telemetry/reflex.md "The Workers"). The Workers and the release that
// hands the words over (apps/telemetry/scripts/reflex-words.ts) both read it here, so the two can never differ.

import { API_ROUTE_RESOURCES } from '@livedoc/api-schema';
import { ServerVocabulary } from '@webbertakken/reflex/worker';

/** Where a job on a schedule goes wrong: no request belongs to it. */
export const SCHEDULE = '/schedule';

/** Where a document's room goes wrong, or another Durable Object. */
export const ROOM = '/room';

type PlaceName = {
  readonly steps: readonly string[];
  readonly name: string;
  /** What fails there answers no request, so Reflex says no share of those. */
  readonly outsideRuns: true;
};

/** What Reflex calls the places that no request belongs to, with "in" before each. */
export const PLACE_NAMES: readonly PlaceName[] = [
  { steps: [SCHEDULE], name: 'the work that runs by the clock', outsideRuns: true },
  { steps: [ROOM], name: 'the room of a document', outsideRuns: true },
];

/** The first word after `/api/` alone: what comes below it may be somebody's. */
const API_ROUTES = [...API_ROUTE_RESOURCES].sort().map((resource) => `/api/${resource}`);

const MCP_ROUTES = ['/mcp', '/oauth', '/.well-known', '/health'];

/** What D1 says of a statement of ours that it cannot run; the word in a blank stays here. */
const sentences = [
  ['UNIQUE constraint failed: [column]', 'Something is written that is there already.'],
  ['FOREIGN KEY constraint failed', 'Something is written that belongs to what is not there.'],
  ['NOT NULL constraint failed: [column]', 'A value is missing in what is written.'],
  ['CHECK constraint failed: [rule]', 'A value is written that its column does not take.'],
  ['no such table: [table]', 'The database lacks a table: a migration did not run.'],
  ['no such column: [column]', 'The database lacks a column: a migration did not run.'],
  ['too many SQL variables', 'A statement asks for more values than D1 takes.'],
  ['string or blob too big', 'A value is larger than D1 takes.'],
  ['D1 DB exceeded its CPU time limit and was reset', 'A query works longer than D1 allows.'],
  ['D1 DB storage operation exceeded timeout', 'A query reads or writes longer than D1 allows.'],
].map(([words, means]) => ({ words: words!, owner: 'project' as const, means: means! }));

/** The words of all our Workers, and those of the pages when these are given: a project has one vocabulary. */
export const workerWords = (pages?: ServerVocabulary): ServerVocabulary =>
  ServerVocabulary.of({
    routes: [...API_ROUTES, ...MCP_ROUTES, SCHEDULE, ROOM],
    sentences,
    beside: pages,
  });
