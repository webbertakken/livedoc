// The page's one teller of Reflex, with what surrounds it in a browser (docs/specs/017-telemetry/reflex.md).

import type { TelemetryAction, TelemetryCategory } from '@livedoc/api-schema';
import { isEdgeSnippetRefusal } from '../edge-snippet';
import {
  PREFERENCES_CHANGED_EVENT,
  readTelemetryOptIn,
  USER_PREFERENCES_STORAGE_KEY,
} from '../opt-in';
import { createTeller } from './teller';

declare const process: { env: Record<string, string | undefined> };

/** A page is left alone at least until it is idle, and told of at the latest after this long. */
const LATEST_START_MS = 2_000;

const teller = createTeller({
  // Only the deploys of docs.nu set the switch (apps/api/hosted-vars.json); the version is the commit that is live.
  version:
    (process.env.NEXT_PUBLIC_REFLEX_ENABLED === 'true' && process.env.NEXT_PUBLIC_BUILD_ID) || null,
  isOptedIn: () => readTelemetryOptIn(),
  onPreferences: (changed) => {
    window.addEventListener(PREFERENCES_CHANGED_EVENT, changed);
    window.addEventListener('storage', ({ key }) => {
      // A key of null: everything was cleared.
      if (key === USER_PREFERENCES_STORAGE_KEY || key === null) changed();
    });
  },
  whenIdle: (then) => {
    // Safari has no `requestIdleCallback`.
    if ('requestIdleCallback' in window)
      window.requestIdleCallback(then, { timeout: LATEST_START_MS });
    else setTimeout(then, LATEST_START_MS);
  },
  load: () => import('./telling'),
  isOfTheEdge: (event) => isEdgeSnippetRefusal(event, window.location.href),
});

/** Begins telling Reflex of this page: once in each page that loads (packages/ui ReflexBoot). */
export const startReflex = (): void => teller.start();

/** Tells Reflex of an error that the app caught itself. Never throws, and tells nothing where it is off. */
export const tellReflexOfError = (thrown: unknown): void => teller.error(thrown);

/** Tells Reflex of one of our own events, which index.ts counts as well. */
export const tellReflexOfEvent = (
  category: TelemetryCategory,
  action: TelemetryAction,
  type?: string,
): void => teller.event(category, action, type);
