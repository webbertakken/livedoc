// Code only an act runs, loaded on first use (docs/specs/034-text-documents/performance.md "Loaded on first use"): kept
// out of the code a surface loads to open, fetched with the parts while the browser is idle once the surface is ready
// (lazy-part-registry.ts), and awaited by the act when it is not in yet. One that cannot load rejects the act's await,
// is logged `[lazy-module] failed <name>`, and is fetched anew by the next act.
import { registerPart } from './lazy-part-registry';

export type LazyModule<T> = {
  /** The module, loading it once (an act awaits it). */
  readonly get: () => Promise<T>;
  readonly loaded: () => boolean;
};

export function lazyModule<T>(name: string, load: () => Promise<T>): LazyModule<T> {
  let module: T | null = null;
  let pending: Promise<T> | null = null;
  const get = (): Promise<T> => {
    if (module) return Promise.resolve(module);
    pending ??= load().then(
      (loaded) => {
        module = loaded;
        return loaded;
      },
      (err: unknown) => {
        // Forgotten, so the next act fetches it anew.
        pending = null;
        console.warn(`[lazy-module] failed ${name}`, err);
        throw err;
      },
    );
    return pending;
  };
  registerPart({
    fetch: () =>
      get().then(
        () => true,
        () => false,
      ),
    loaded: () => module !== null,
  });
  return { get, loaded: () => module !== null };
}
