// API-worker type surface. The wire-format DTOs are now defined in
// `@livedoc/api-schema` so the api worker and the live editor
// share the same source of truth (no more parallel type definitions
// drifting between them — see AGENTS.md's reuse-over-duplication
// rule). This file re-exports the canonical names under the
// historical `*DTO` aliases the worker code already uses, and adds
// the worker-only `Env` binding shape that has nowhere else to live.

import type { PdfReader } from './pdf-reader/pdf-reader';

export type {
  LiveDoc as DocumentDTO,
  DocumentSummary,
  TabSummary as TabSummaryDTO,
  TabRecord as TabDTO,
  Folder as FolderDTO,
  CustomTheme as CustomThemeDTO,
  CustomThemeDefinition,
  ApiToken as ApiTokenDTO,
  ImageSummary,
  ParticipantRecord as ParticipantDTO,
  ParticipantPresence,
  ShareRole,
  ShareLink as ShareLinkDTO,
  ServerMessage,
  ClientMessage,
} from '@livedoc/api-schema';

// What a content module runs with (docs/specs/006-document/document-storage.md): the worker's bindings
// and the document's own SQLite as `DOCUMENT_DB`, inside the document's room. The worker's Env has no DOCUMENT_DB,
// so a content module called from the worker does not compile.
export type DocumentEnv = Env & { DOCUMENT_DB: D1Database };

// Worker bindings injected by Cloudflare at runtime. Not part of the
// wire format (purely a server-side capability handle).
export type Env = {
  DB: D1Database;
  DOCUMENT_ROOM: DurableObjectNamespace<import('./document-room/document-room').DocumentRoom>;
  // The key-value rooms from before the content moved (docs/specs/006-document/document-storage-move.md).
  LEGACY_DOCUMENT_ROOM: DurableObjectNamespace<
    import('./document-room/legacy-document-room').LegacyDocumentRoom
  >;
  // The live build id: the deploy's commit, the same one baked into the editor build as
  // NEXT_PUBLIC_BUILD_ID (docs/specs/016-platform/stale-builds.md). Unset (local dev, a self-host that
  // sets neither) leaves it off the server release signal.
  BUILD_ID?: string;
  // The OAuth server the CLI signs in through (docs/specs/015-api/cli.md), an https origin.
  OAUTH_ISSUER?: string;
  // The oldest CLI the api accepts writes from, x.y.z; unset for no floor.
  CLI_MIN_VERSION?: string;
  // R2 bucket holding image-element bytes (docs/specs/009-elements/images.md). Optional so
  // self-hosters who haven't provisioned R2 can still deploy the
  // api worker: when unbound, the image endpoints all return 503
  // and the live app hides the Image palette entry.
  IMAGES?: R2Bucket;
  // R2 bucket holding files' bytes exactly: the blob store (docs/specs/006-document/blob-store.md). Optional as
  // IMAGES is: without it every blob store route answers 503 files_unavailable, and no PDF document can be made.
  FILES?: R2Bucket;
  // The mark faces a PDF's bake sets words in (routes/pdf-faces.ts): the worker's static assets. Optional: without
  // them GET /api/pdf/faces/<key> answers 503 faces_unavailable, and a CLI's bake of typed words is refused by name.
  MARK_FACES?: Fetcher;
  // What one network may read in a minute, in units (docs/specs/016-platform/read-limit.md): pages and tokens on the
  // first, stored files on the second. Optional: a host without them holds no read.
  READ_RATE_LIMITER?: { limit: (input: { key: string }) => Promise<{ success: boolean }> };
  PICTURE_READ_RATE_LIMITER?: { limit: (input: { key: string }) => Promise<{ success: boolean }> };
  // The PDF reader's own Worker, and how long it may work for one asker in a minute (docs/specs/035-pdf-documents/
  // performance.md "Where the engine runs"). Optional: a host without the first reads where it is asked, one without
  // the second counts nothing.
  PDF_READER?: PdfReader;
  PDF_READER_RATE_LIMITER?: { limit: (input: { key: string }) => Promise<{ success: boolean }> };
  // Report a Bug (docs/specs/016-platform/bug-reports.md): the screenshots bucket (90-day lifecycle), the burst gate
  // per network, and the Bug Tracker document and board tab reports are filed on. Each optional: without the bucket a
  // report goes without its screenshot, without the limiter only the D1 window limits, and without the two ids every
  // report is stored (reason `unconfigured`).
  BUG_SCREENSHOTS?: R2Bucket;
  BUG_REPORT_RATE_LIMITER?: { limit: (input: { key: string }) => Promise<{ success: boolean }> };
  BUG_REPORT_DOCUMENT_ID?: string;
  BUG_REPORT_TAB_ID?: string;
  // Report abuse (docs/specs/016-platform/abuse-reports.md): the Abuse Reports document and board tab, both set or the
  // deployment takes no abuse reports (404 not_enabled), and the burst gate per network and per notifier (optional:
  // without it no limit, logged).
  ABUSE_REPORT_DOCUMENT_ID?: string;
  ABUSE_REPORT_TAB_ID?: string;
  ABUSE_REPORT_RATE_LIMITER?: { limit: (input: { key: string }) => Promise<{ success: boolean }> };
  // Worker issues (docs/specs/016-platform/worker-issues.md): the webhook secret Cloudflare sends in `cf-webhook-auth`
  // (`wrangler secret put WORKER_ISSUES_WEBHOOK_SECRET`; unset, the receiver answers as an unknown route), the burst
  // gate per network (absent, no throttle), and the ledger (absent, no once-only guard, holding or remembered address).
  WORKER_ISSUES_WEBHOOK_SECRET?: string;
  WORKER_ISSUES_RATE_LIMITER?: { limit: (input: { key: string }) => Promise<{ success: boolean }> };
  WORKER_ISSUES_LEDGER?: DurableObjectNamespace<
    import('./worker-issues/ledger').WorkerIssuesLedger
  >;
  // The counters of written rows (docs/specs/016-platform/written-rows.md): one for each payer and one for everybody.
  // Optional: a host without the binding counts nothing and stops nobody.
  WRITTEN_ROWS_LEDGER?: DurableObjectNamespace<import('./written-rows/ledger').WrittenRowsLedger>;
  // Beside every limit that goes by a guest's id, the same for the network it comes from (guest-network-limit.ts), as
  // new ids cost nothing: the first for changes and reads, the second for what fetches from elsewhere.
  GUEST_NETWORK_RATE_LIMITER?: { limit: (input: { key: string }) => Promise<{ success: boolean }> };
  GUEST_NETWORK_FETCH_RATE_LIMITER?: {
    limit: (input: { key: string }) => Promise<{ success: boolean }>;
  };
  // Cloudflare Workers Rate Limiting API binding. Caps per-owner
  // writes (request-method.ts) at the configured limit/period in
  // wrangler.toml. Optional so self-host deployments without the
  // feature flag still serve (the check helper returns "allowed"
  // when the binding is absent).
  WRITE_RATE_LIMITER?: { limit: (input: { key: string }) => Promise<{ success: boolean }> };
  // Per-IP limiter for the anonymous telemetry ingest (docs/specs/017-telemetry/telemetry.md),
  // SEPARATE from WRITE_RATE_LIMITER so it never competes with users'
  // real document writes. Keyed on CF-Connecting-IP. Optional: absent
  // (self-host) falls through to "allow", same as the write limiter.
  EVENTS_RATE_LIMITER?: { limit: (input: { key: string }) => Promise<{ success: boolean }> };
  // Per-IP limiter for share-code resolution (GET /api/share/<code>),
  // which carries the optional share password and is otherwise an
  // unauthenticated read exempt from WRITE_RATE_LIMITER. Bounds blind
  // password / share-code guessing. Keyed on CF-Connecting-IP. Optional:
  // absent (self-host) → "allow".
  SHARE_RATE_LIMITER?: { limit: (input: { key: string }) => Promise<{ success: boolean }> };
  // Share-password guesses (docs/specs/013-workspace/share-password.md "Guessing is limited"): per network, per document.
  SHARE_GUESS_VISITOR_LIMITER?: {
    limit: (input: { key: string }) => Promise<{ success: boolean }>;
  };
  SHARE_GUESS_ITEM_LIMITER?: { limit: (input: { key: string }) => Promise<{ success: boolean }> };
  // Per-IP throttle for GET /api/unfurl (docs/specs/009-elements/link-cards.md) — an unauthenticated
  // outbound page fetch, so bound abuse. Keyed on CF-Connecting-IP. Optional:
  // absent (self-host) → "allow".
  UNFURL_RATE_LIMITER?: { limit: (input: { key: string }) => Promise<{ success: boolean }> };
  // Per-spreadsheet limiter for the imports' fetches (docs/specs/029-sheets/imports.md "The api's guards"); cache hits
  // are not counted. Optional: absent (self-host) → "allow".
  SHEET_IMPORT_RATE_LIMITER?: { limit: (input: { key: string }) => Promise<{ success: boolean }> };
  // "on" lets a spreadsheet's imports fetch from the web (imports.md); anything else, a refusal. Hosted profile only.
  SHEET_IMPORTS?: string;
  // "on" lets Insert > Image > By URL fetch a picture from the web (docs/specs/009-elements/images.md "A picture by its
  // address"); anything else, `404 not_enabled`. Hosted profile only.
  IMAGES_BY_URL?: string;
  // Per-owner limiter for GET /api/images/by-url (D666). Optional: absent (self-host) → "allow".
  IMAGE_URL_RATE_LIMITER?: { limit: (input: { key: string }) => Promise<{ success: boolean }> };
  // The time stamp authority the host names (docs/specs/035-pdf-documents/signing.md "The time stamp authority"): its
  // https address and its name as people read it; both set, it is offered and relayed to.
  PDF_TIME_STAMP_URL?: string;
  PDF_TIME_STAMP_NAME?: string;
  // The credentials an authority asks for, sent as its Authorization header: a secret (wrangler secret put).
  PDF_TIME_STAMP_AUTHORIZATION?: string;
  // Time stamps relayed a minute per owner; absent, the general write limiter alone.
  PDF_TIME_STAMP_RATE_LIMITER?: {
    limit: (input: { key: string }) => Promise<{ success: boolean }>;
  };
  // Per-owner limiter for POST /api/drive/token (docs/specs/022-drive-mirror/drive-mirror.md,
  // "Tokens"): each call reaches Google's token endpoint, so it gets a far
  // tighter bound than the general write limiter. Keyed on the account id.
  // Optional: absent (self-host) → "allow".
  DRIVE_TOKEN_RATE_LIMITER?: { limit: (input: { key: string }) => Promise<{ success: boolean }> };
  // Per-network limiter for a form link's reads and responses (docs/specs/030-forms/forms.md "Abuse and limits").
  FORM_RATE_LIMITER?: { limit: (input: { key: string }) => Promise<{ success: boolean }> };
  // Per-network limiter for an invite email's Decline link (docs/specs/013-workspace/teams.md "Declining from the
  // email"), keyed `invite-decline:<address range>`, and a text document email's settings link
  // (docs/specs/034-text-documents/review.md "Notifications"), keyed `notice-link:<address range>`: open doors, so
  // the owner-keyed limiter cannot key them.
  // Optional: absent (self-host) → "allow".
  TEAM_INVITE_RATE_LIMITER?: { limit: (input: { key: string }) => Promise<{ success: boolean }> };
  // Telemetry on/off switch (docs/specs/017-telemetry/telemetry.md). Authoritative: gates both
  // POST /api/events and GET /api/telemetry/summary. A plain
  // wrangler.toml [vars] string; only the literal "true" enables it.
  // Absent/anything-else keeps telemetry fully off — the self-host
  // default, so OSS forks never ingest or serve analytics unless they
  // opt in.
  TELEMETRY_ENABLED?: string;
  // Reflex (docs/specs/017-telemetry/reflex.md): the address of this deployment's project there, and
  // the key that lets a site pass on what its visitors tell. Without the address nothing is passed on.
  REFLEX_URL?: string;
  REFLEX_SITE_KEY?: string;
  // Shared secret proving a /api/events post came from one of our own
  // workers over a service binding, not the open internet (docs/specs/017-telemetry/telemetry.md, issue
  // #36). Those calls carry no CF-Connecting-IP, so they all collapsed onto
  // one 'anonymous' rate-limit key and throttled each other. Optional:
  // unset means no caller is ever exempt, which is the pre-existing
  // behaviour and keeps self-hosting working with no configuration.
  INTERNAL_EVENTS_KEY?: string;
  // The Sheets migration's switch (docs/specs/029-sheets/migration.md "How it runs"): `dry` plans every document
  // and writes counts to D1, `run` migrates and `restore` puts migrated documents back; absent or anything else is off. A plain var, in hosted-vars.json when docs.nu turns it on.
  SHEETS_MIGRATION?: string;
  // The content summaries' one-off refresh (docs/specs/006-document/document-storage.md "Refreshing the summaries"):
  // `dry` counts, `run` writes; absent or anything else is off. A plain var, in hosted-vars.json when docs.nu turns it on.
  SUMMARY_REFRESH?: string;
  // The Pages migration's switch (docs/specs/034-text-documents/migration.md "Running it"): `dry` counts every
  // document and writes the counts to D1; absent or anything else is off. A plain var, in hosted-vars.json when docs.nu
  // turns it on.
  PAGES_MIGRATION?: string;
  // Resend API key (docs/specs/014-identity/transactional-email.md): the email transport when no `EMAIL` binding
  // exists (email/transport.ts). `wrangler secret put RESEND_API_KEY`; `apps/api/.dev.vars` locally.
  RESEND_API_KEY?: string;
  // Cloudflare Email Service's send_email binding: the preferred email transport (email/transport.ts).
  EMAIL?: { send: (message: Record<string, unknown>) => Promise<{ messageId: string }> };
  // "1" on previews and in the local e2e stack: every email is kept in `email_outbox` instead of being sent,
  // and `GET /api/preview/outbox` reads it back (docs/specs/014-identity/auth-and-guest-access.md "Previews").
  EMAIL_OUTBOX?: string;
  // From identity for outbound email (optional). Defaults to "LiveDoc <hello@docs.nu>". Its domain must be one
  // the transport may send from.
  EMAIL_FROM?: string;
  // The emails a day the provider sends for this deployment (a plain var); 1000 unset. The ceilings that keep room for
  // sign-in codes are shares of it (email/ceilings.ts).
  EMAIL_DAILY_LIMIT?: string;
  // Sign-in (docs/specs/014-identity/auth-and-guest-access.md). The secret is the switch: unset, the deployment is
  // guest-only. BETTER_AUTH_SECRETS ("2:new,1:old") rotates it. Secrets via `wrangler secret put`.
  BETTER_AUTH_SECRET?: string;
  BETTER_AUTH_SECRETS?: string;
  // Google sign-in: the OAuth client (a var) and its secret. Separate from the Drive mirror's client.
  GOOGLE_AUTH_CLIENT_ID?: string;
  GOOGLE_AUTH_CLIENT_SECRET?: string;
  // Sign-in rate limit: every POST under /api/auth per IP. An absent binding (self-host) allows.
  AUTH_RATE_LIMITER?: { limit: (input: { key: string }) => Promise<{ success: boolean }> };
  // Public origin of the deployment: links in emails, and sign-in's base URL and token issuer. Defaults to
  // "https://docs.nu" for emails; sign-in is off without it.
  APP_BASE_URL?: string;
  // WHOSE model, and where (docs/specs/007-editor/ai-assistance.md). The PROVIDER is inferred from which of
  // these keys is set, because a key is provider-specific and its name should
  // say so — see ai-provider.ts. Each feature takes its own provider from them
  // (the assistant prefers OpenAI, the crop reader Google); one key serves
  // both. None = the whole AI surface is hidden (capabilities reports aiEnabled:false and the AI routes
  // answer 503), which is the self-host default.
  //
  // Set via `wrangler secret put <NAME>` in production; drop into
  // `apps/api/.dev.vars` for local dev (gitignored, never commit).
  GOOGLE_AI_STUDIO_API_KEY?: string;
  OPENAI_API_KEY?: string;
  // Any other OpenAI-compatible endpoint (Mistral, OpenRouter, a local
  // llama.cpp or Ollama). Needs AI_BASE_URL and AI_MODEL with it.
  AI_API_KEY?: string;
  AI_BASE_URL?: string;
  // The assistant's model, overriding its provider's default. Reaches the
  // reader only when the reader runs on the same provider.
  AI_MODEL?: string;
  // The crop reader's model (docs/specs/021-event-storming/event-storming.md Phase 8), beating every default.
  AI_VISION_MODEL?: string;
  // The model that answers an ask on an Event Storming board (docs/specs/021-event-storming/asks.md "The built-in
  // hand"), beating the provider's small model.
  AI_STORM_MODEL?: string;
  // Per-IP rate limiter for POST /api/ai. Caps AI requests at 20/60s
  // per IP so a single client can't exhaust the operator's model budget.
  // Optional: absent (self-host) falls through to "allow".
  AI_RATE_LIMITER?: { limit: (input: { key: string }) => Promise<{ success: boolean }> };
  // Explorer Home's reads (docs/specs/013-workspace/explorer-home.md), per owner. Absent binding
  // (a self-host) allows every read.
  HOME_RATE_LIMITER?: { limit: (input: { key: string }) => Promise<{ success: boolean }> };
  // Content search (docs/specs/013-workspace/content-search.md "Limits and abuse"): 120 a minute per person.
  SEARCH_RATE_LIMITER?: { limit: (input: { key: string }) => Promise<{ success: boolean }> };
  // Workbench ticket mints and pairing requests (docs/specs/013-workspace/workbench-embeds.md), keyed on the
  // token id: WORKBENCH_TICKETS_PER_MINUTE a minute. Absent binding (a self-host) allows every mint.
  WORKBENCH_TICKET_RATE_LIMITER?: {
    limit: (input: { key: string }) => Promise<{ success: boolean }>;
  };
  // Per-token read limiter for token-authed GETs (docs/specs/015-api/public-api-and-tokens.md §3.5), keyed on the
  // token id. Token writes ride the WRITE_RATE_LIMITER (also keyed on the
  // token id); this covers reads, which that one doesn't. Optional: absent
  // (self-host) falls through to "allow".
  API_TOKEN_READ_RATE_LIMITER?: {
    limit: (input: { key: string }) => Promise<{ success: boolean }>;
  };
  // Comma-separated Origin allow-list for POST /api/ai (docs/specs/007-editor/ai-assistance.md).
  // When set, the worker rejects 403 unless the request's Origin
  // header exactly matches one of the entries (trimmed for
  // whitespace). Unset = no check, matching the historical
  // behaviour so self-host upgrades don't break. Hosted
  // docs.nu sets this in apps/api/wrangler.toml [vars] (NOT the
  // dashboard, which a deploy wipes) to the apex "https://docs.nu"
  // alone: www.docs.nu 301s to the apex, so the apex is what a browser sends.
  AI_ALLOWED_ORIGINS?: string;
  // When the literal string "true", POST /api/ai requires a verified
  // session token and rejects the X-Owner-Id guest path with 401
  // (docs/specs/007-editor/ai-assistance.md). Anything else (unset, "false", any other value) keeps
  // the guest path open. Self-hosters who run without sign-in stay on
  // the open path by default.
  AI_REQUIRE_ACCOUNT?: string;
  // The AI daily allowance (docs/specs/007-editor/ai-assistance.md "Daily allowance"): model requests per UTC day for
  // a guest's IP, for an account, and for the whole deployment. Decimal strings read as the image caps are; unset or
  // non-positive = uncapped (the self-host default). Hosted docs.nu sets "20", "100" and "500" in hosted-vars.json.
  AI_DAILY_REQUESTS_PER_IP?: string;
  AI_DAILY_REQUESTS_PER_ACCOUNT?: string;
  AI_DAILY_REQUESTS_TOTAL?: string;
  // Per-owner soft cap on the number of images one owner may keep
  // in the gallery (docs/specs/009-elements/images.md). Stored as a decimal string in
  // wrangler.toml [vars]; parsed via parseInt at request time.
  // Unset or non-positive = no limit (the OSS self-host default
  // where the operator runs their own storage budget). Hosted
  // docs.nu sets this to "100".
  IMAGE_MAX_PER_OWNER?: string;
  // Per-owner soft cap on the total bytes one owner may keep in
  // the gallery (docs/specs/009-elements/images.md). Stored as a decimal byte count in
  // wrangler.toml [vars]; parsed via parseInt at request time.
  // Unset or non-positive = no limit. Hosted docs.nu sets
  // this to "104857600" (100 MB).
  IMAGE_MAX_BYTES_PER_OWNER?: string;
  // The most bytes one owner's blobs may count (docs/specs/006-document/blob-store.md "Getting bytes in"), a decimal
  // byte count read as the image caps are. Unset or non-positive = no allowance. Hosted docs.nu sets "1073741824".
  FILE_MAX_BYTES_PER_OWNER?: string;
  // The same for a guest, who needs no account to be one; unset, a guest has the owner's.
  FILE_MAX_BYTES_PER_GUEST?: string;
  // Google Drive mirror (docs/specs/022-drive-mirror/drive-mirror.md, "Self-hosting").
  // GOOGLE_CLIENT_ID (plain var) switches the feature on at all; with
  // GOOGLE_CLIENT_SECRET and DRIVE_TOKEN_KEY (both secrets) the worker brokers
  // refresh tokens, otherwise the browser holds its own short-lived tokens.
  // Unset = every /api/drive route answers 404 drive_not_configured.
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  // base64 of 32 random bytes (`openssl rand -base64 32`): seals refresh
  // tokens (AES-GCM) and, through HKDF, signs the consent state.
  DRIVE_TOKEN_KEY?: string;
  // Test-only: where the token exchange and revoke go instead of
  // https://oauth2.googleapis.com (the e2e suite's fake Google). Never set
  // by a real deployment.
  GOOGLE_OAUTH_BASE_URL?: string;
};
