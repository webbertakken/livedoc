// `cloudflare:workers` for node tests (aliased in vitest.config.ts): no bindings, so nothing is told. Not a `.test.ts`
// file, so vitest doesn't collect it as a suite.
export const env = {};

/** The runtime keeps `work` going past its request; a test's process does so by itself. */
export function waitUntil(work: Promise<unknown>): void {
  void work;
}
