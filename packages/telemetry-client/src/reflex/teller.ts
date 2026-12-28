// What a page tells Reflex, our own counter of visits and errors, beside the events of index.ts
// (docs/specs/017-telemetry/reflex.md). This part is on every page and stays small: it hears errors from the start,
// and fetches the rest once the page is idle.

import type { Telling } from './telling';

/** An error storm before the rest has loaded says nothing more than its first few. */
const MOST_EARLY_ERRORS = 20;

const isOfAnExtension = (thrown: unknown): boolean =>
  thrown instanceof Error && /-extension:\/\//.test(thrown.stack ?? '');

/** What the package itself leaves out of the errors that nothing caught, for those that come before it does. */
const isOfThisSite = ({ error, message, filename }: ErrorEvent): boolean =>
  (!filename || filename.startsWith(`${window.location.origin}/`)) &&
  !message.includes('ResizeObserver loop') &&
  !isOfAnExtension(error);

export type TellerSurroundings = {
  /** Null in a build that tells nothing: a self-host, a preview, a developer's machine. */
  version: string | null;
  /** Whether the Settings switch is on (docs/specs/007-editor/user-preferences.md). */
  isOptedIn: () => boolean;
  /** Calls back whenever the preferences may have changed, in this tab or another. */
  onPreferences: (changed: () => void) => void;
  whenIdle: (then: () => void) => void;
  load: () => Promise<{ beginTelling: (version: string) => Telling }>;
  /** Whether Cloudflare's own snippet raised it (index.ts isEdgeSnippetRefusal). */
  isOfTheEdge: (event: ErrorEvent) => boolean;
};

export function createTeller(around: TellerSurroundings) {
  const { version, isOptedIn, onPreferences, whenIdle, load, isOfTheEdge } = around;
  let telling: Telling | null = null;
  let isLoading = false;
  let isOn = false;
  let hasStarted = false;
  let early: unknown[] = [];

  function error(thrown: unknown): void {
    if (!isOn) return;
    if (telling) telling.error(thrown);
    else if (early.length < MOST_EARLY_ERRORS) early.push(thrown);
  }

  /** Resolves once the rest is there, or could not be fetched. */
  async function begin(): Promise<void> {
    if (telling || isLoading || version === null) return;
    isLoading = true;
    try {
      const { beginTelling } = await load();
      // Switched off while it loaded: nothing may be told.
      if (!isOn) return;
      telling = beginTelling(version);
      for (const thrown of early.splice(0)) telling.error(thrown);
    } catch (reason) {
      console.warn('[reflex] could not be loaded; this page tells it nothing', reason);
    } finally {
      isLoading = false;
    }
  }

  function follow(): void {
    const wasOn = isOn;
    isOn = isOptedIn();
    if (isOn === wasOn) return;
    if (isOn) {
      void begin().then(() => isOn && telling?.turn('on'));
      return;
    }
    early = [];
    void telling?.turn('off');
  }

  return {
    /** Once in each page that loads. */
    start(): void {
      if (hasStarted || version === null) return;
      hasStarted = true;
      isOn = isOptedIn();
      onPreferences(follow);
      // Registered before the package's own listener, so what is stopped here never reaches it.
      window.addEventListener('error', (event) => {
        if (isOfTheEdge(event)) event.stopImmediatePropagation();
        else if (!telling && isOfThisSite(event)) error(event.error ?? event.message);
      });
      window.addEventListener('unhandledrejection', ({ reason }) => {
        if (!telling && !isOfAnExtension(reason)) error(reason);
      });
      if (isOn) whenIdle(() => void begin());
    },

    /** An error that the app caught itself, so the window never hears of it. */
    error,
  };
}
