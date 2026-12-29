// Our own events in the words that Reflex takes (docs/specs/017-telemetry/reflex.md "Events"). The pages tell each event
// through reflexEvent, and the release hands over what reflexEvent makes of every event the code can send, so the two
// never differ.

import { API_ACTIONS } from './api-actions';
import { API_ROUTE_RESOURCES, errorTypeToken } from './error-telemetry';
import type { TelemetryAction, TelemetryCategory } from './telemetry-schema';

export type ReflexEvent = readonly [category: string, action: string, type: string];

/** The type of an event that has none: Reflex wants one of every action that has others with a type. */
export const NO_TYPE = 'Plain';

const HTTP_STATUSES = [400, 401, 403, 404, 409, 410, 413, 415, 422, 429, 500, 502, 503, 504];
const KNOWN_STATUSES: ReadonlySet<string> = new Set(HTTP_STATUSES.map(String));
const METHODS = ['get', 'post', 'put', 'patch', 'delete'];

/** Told as the error itself, with the line it arose at (docs/specs/017-telemetry/reflex.md "Errors"). */
const TOLD_AS_AN_ERROR = /^(?:Uncaught|UnhandledRejection|Render|DocumentLoad)\./;

/** `409` as it is; one that no answer of ours has, as `4xx`. */
const statusWord = (status: string): string =>
  KNOWN_STATUSES.has(status) ? status : `${status.slice(0, 1)}xx`;

/**
 * An error's type without what cannot be listed: the worker's own code of a refusal, the words of a route below its
 * resource, and a rare status.
 */
function errorWord(type: string): string {
  const [kind = '', where = '', which = ''] = type.split('.');
  const status = /^Http(\d{3})$/.exec(kind)?.[1];
  if (status) return errorTypeToken(`Http${statusWord(status)}`, where);
  if (kind === 'Network' || kind === 'Confined') return errorTypeToken(kind, where, which);
  return type;
}

/** One of our events for Reflex, or null for one that it is told in another way. */
export function reflexEvent(
  category: TelemetryCategory,
  action: TelemetryAction,
  type?: string | null,
): ReflexEvent | null {
  // A visit tells its pages by itself.
  if (category === 'Page') return null;
  if (category !== 'Error') return [category, action, type || NO_TYPE];
  if (action === 'Client' && TOLD_AS_AN_ERROR.test(type ?? '')) return null;
  return [category, action, errorWord(type || NO_TYPE)];
}

/** Every type that a failed request has, given what was asked; 499 and 599 stand for the rare statuses. */
export const httpErrorTypes = (asked: readonly string[]): readonly string[] =>
  [...HTTP_STATUSES, 499, 599].flatMap((status) =>
    asked.map((what) => errorTypeToken(`Http${status}`, what)),
  );

/** Every type of `Error·Api` that the editor can send, whose parts are each from a closed list. */
export const apiErrorTypes = (): readonly string[] => [
  ...httpErrorTypes(API_ACTIONS),
  ...['Network', 'Confined'].flatMap((kind) =>
    METHODS.flatMap((method) =>
      [...API_ROUTE_RESOURCES, 'unknown'].map((resource) => errorTypeToken(kind, method, resource)),
    ),
  ),
];
