// Every event that LiveDoc's code can send, read off the code itself (emitter-scan.ts, computed-emitters.ts), and those
// among them that Reflex is told (docs/specs/017-telemetry/reflex.md "Events"). It scans the repository, so only the
// tests and the release (scripts/hand-over-to-reflex.mjs) run it, never the dashboard.

import { join, resolve } from 'node:path';
import {
  reflexEvent,
  type TelemetryAction,
  type TelemetryCategory,
  type TelemetryEvent,
} from '@livedoc/api-schema';
import { COMPUTED_EMITTERS } from './computed-emitters';
import { COMPUTED, scanEmitters } from './emitter-scan';

const REPO = resolve(import.meta.dirname, '../../..');

/** Whose events reach Reflex: the pages, the packages they are made of, and the Workers. A run of the CLI is told by itself. */
const TOLD_BY = [
  'apps/live/',
  'apps/help/',
  'apps/marketing/',
  'packages/',
  'apps/api/',
  'apps/mcp/',
];

/** Told as the error itself, with the line it arose at (docs/specs/017-telemetry/reflex.md "The Workers"). */
const TOLD_AS_AN_ERROR = 'apps/api/src/request-failure.ts';

type Sent = Required<TelemetryEvent> & { readonly path: string };

/** Each event with the file that sends it; a computed one once for each value it can have. */
export const everyEvent = (): readonly Sent[] =>
  scanEmitters(REPO, ['apps', 'packages'], join(REPO, 'apps', 'telemetry')).flatMap(
    ({ category, action, type, path }) => {
      // A pass-through, whose events are scanned at their source (metric-emitters.test.ts DYNAMIC_EMITTERS).
      if (typeof category !== 'string' || typeof action !== 'string') return [];
      const values =
        type === COMPUTED
          ? (COMPUTED_EMITTERS[`${path} ${category}·${action}`]?.values ?? [])
          : [type];
      return values.map((value) => ({
        category: category as TelemetryCategory,
        action: action as TelemetryAction,
        type: value,
        path,
      }));
    },
  );

export type ReflexTypes = Record<string, Record<string, string[]>>;

/** What Reflex may be told of our events: category, action, and every type of it. */
export function reflexEvents(events: readonly Sent[] = everyEvent()): ReflexTypes {
  const words = new Map<string, Map<string, Set<string>>>();
  for (const { category, action, type, path } of events) {
    const isTold = path !== TOLD_AS_AN_ERROR && TOLD_BY.some((from) => path.startsWith(from));
    const event = isTold ? reflexEvent(category, action, type) : null;
    if (!event) continue;
    const actions = words.get(event[0]) ?? new Map<string, Set<string>>();
    words.set(event[0], actions.set(event[1], (actions.get(event[1]) ?? new Set()).add(event[2])));
  }
  return Object.fromEntries(
    [...words].map(([category, actions]) => [
      category,
      Object.fromEntries([...actions].map(([action, types]) => [action, [...types].sort()])),
    ]),
  );
}
