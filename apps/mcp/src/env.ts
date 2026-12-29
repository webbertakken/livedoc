// Worker bindings (wrangler.toml), in their own module so tools / api / render
// can import the type without cycling through the Hono entrypoint.
export type Env = {
  // Service binding to docs-nu-api — tools forward to /api/* through it,
  // carrying the caller's Bearer livedoc_ token.
  API: Fetcher;
  // OAuth 2.1 state: client registrations, authorize sessions, codes.
  OAUTH_KV: KVNamespace;
  // Client registrations a minute, for each network (wrangler.toml). Optional: unbound, only the hour is counted.
  REGISTER_RATE_LIMITER?: { limit(input: { key: string }): Promise<{ success: boolean }> };
  // Base URL of the app that hosts the OAuth consent page (apps/live). The
  // authorize endpoint redirects the signed-in user there. Defaults to the
  // hosted app; self-hosters point it at their own live origin.
  CONSENT_BASE_URL?: string;
  // Shared secret that marks our telemetry posts as coming from this worker
  // rather than the open internet (docs/specs/017-telemetry/telemetry.md, issue #36). Optional: without it
  // the posts still work, they just share the anonymous per-IP rate-limit
  // bucket, which is what was silently dropping them. Must match the api
  // worker's INTERNAL_EVENTS_KEY.
  INTERNAL_EVENTS_KEY?: string;
  // The api's `ProbeAnswers` entrypoint (docs/specs/016-platform/worker-issues.md "Probe answers"): counts a `2xx`
  // this worker gave a probe path. Optional: unbound, an answer is still logged, and its count logs at error.
  PROBE_ANSWERS?: { count(): Promise<void> };
  // Our project at Reflex, its key and the commit that is live (docs/specs/017-telemetry/reflex.md "The Workers").
  // Only docs.nu's deploys set them, and without them nothing is told.
  REFLEX_URL?: string;
  REFLEX_SITE_KEY?: string;
  BUILD_ID?: string;
};
