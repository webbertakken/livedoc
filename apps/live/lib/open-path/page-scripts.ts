// The page's own scripts first (docs/specs/016-platform/web-performance.md "After the page's own scripts"). The bundler
// builds each loader's chunk list assuming every script the page's HTML lists has run, and leaves out the modules they
// hold; those scripts are async and hydration does not wait for all of them, so a loader asked early (the canvas's
// code, a surface's, an element kind family) could run before one of them and require a module that is not there yet.
// The HTML's scripts carry the `async` attribute; the chunks a loader injects do not, and are never waited on.
import { debugLog } from '@/lib/debug-log';

// How long a loader waits for the page's scripts at most before it is asked anyway: a script that never answers must
// not hold a tab's code back for ever. Safe range: 5 to 30 s (a first load on a slow link takes about 2 s).
export const PAGE_SCRIPTS_MAX_WAIT_MS = 10_000;

const PAGE_SCRIPTS = 'script[async][src*="/_next/static/chunks/"]';

// Whether a script has arrived: the browser holds its resource timing once its body is in, and runs an async script
// as soon as it is.
const arrived = (script: HTMLScriptElement): boolean =>
  performance.getEntriesByName(script.src).length > 0;

function settledScript(script: HTMLScriptElement): Promise<void> {
  return new Promise((done) => {
    script.addEventListener('load', () => done(), { once: true });
    script.addEventListener('error', () => done(), { once: true });
  });
}

/** Runs `load` once every script the page's HTML lists has arrived or failed, or after the longest wait. */
export async function afterPageScripts<T>(load: () => Promise<T>): Promise<T> {
  // Outside a browser (a worker, a test in Node) there is no page to wait for.
  if (typeof document === 'undefined') return load();
  const pending = [...document.querySelectorAll<HTMLScriptElement>(PAGE_SCRIPTS)].filter(
    (script) => !arrived(script),
  );
  if (pending.length > 0) {
    const started = performance.now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      Promise.all(pending.map(settledScript)),
      new Promise<void>((done) => (timer = setTimeout(done, PAGE_SCRIPTS_MAX_WAIT_MS))),
    ]);
    clearTimeout(timer);
    debugLog(
      `[page-scripts] waited ms=${Math.round(performance.now() - started)} pending=${pending.length}`,
    );
  }
  return load();
}
