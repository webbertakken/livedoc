// `cloudflare:workers` for node tests (aliased in vitest.config.ts): the Durable Object and entrypoint base classes
// keep the state and env they were built with, as the runtime's do. Not a `.test.ts` file, so vitest doesn't collect
// it as a suite.
/** The bindings of the Worker: none, so nothing that reads them at its top finds docs.nu's. */
export const env = {};

export class DurableObject<Env = unknown> {
  protected ctx: DurableObjectState;
  protected env: Env;

  constructor(ctx: DurableObjectState, env: Env) {
    this.ctx = ctx;
    this.env = env;
  }
}

export class WorkerEntrypoint<Env = unknown> {
  protected ctx: ExecutionContext;
  protected env: Env;

  constructor(ctx: ExecutionContext, env: Env) {
    this.ctx = ctx;
    this.env = env;
  }
}

/** The runtime keeps `work` going past its request; a test's process does so by itself. */
export function waitUntil(work: Promise<unknown>): void {
  void work;
}
