// What a request's method means, in one place (docs/specs/015-api/public-api-and-tokens.md §3.4): the methods that
// read are named, and every other one is a write. A method nobody thought of is therefore held by the read-only
// refusal, the write limit and the body cap before a route can answer it.

/** `OPTIONS` is the CORS preflight, answered before any gate. */
const READ_METHODS: ReadonlySet<string> = new Set(['GET', 'HEAD', 'OPTIONS']);

export const isWriteMethod = (method: string): boolean => !READ_METHODS.has(method);
