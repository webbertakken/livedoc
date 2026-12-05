// The api client the MCP and the CLI share (docs/specs/015-api/cli.md): one injected
// fetch, the caller's headers, JSON and text answers, and an `ApiError` naming the status and the body's
// error code. A 5xx or a request that never completed is reported through `onFailure`; a 4xx is the
// caller's to handle, never reported.

type ApiClientOptions = {
  // Where the api answers: `https://docs-nu-api/api` over the MCP's binding, the host's api base for the CLI.
  baseUrl: string;
  fetch: (request: Request) => Promise<Response>;
  // Authorization, the client header, a share code when addressed by a link.
  headers: () => Record<string, string>;
  // `Http503`, `Internal`: 5xx answers and requests that never completed.
  onFailure?: (kind: string) => void;
  timeoutMs?: number;
  // How a create waits before it is sent once more (E25); a timer unless a test passes its own.
  wait?: (ms: number) => Promise<void>;
};

export type ApiClient = {
  fetch(path: string, init?: RequestInit): Promise<Response>;
  json<T>(path: string, init?: RequestInit): Promise<T>;
  // The body, its ETag, and every header of the answer (a text document view's X-State-Vector).
  text(
    path: string,
    init?: RequestInit,
  ): Promise<{ body: string; etag: string | null; headers: Headers }>;
};

// How much of a failing answer's body an error carries.
// The most of an error body its message quotes; `body` keeps it whole, so its code and text still parse.
export const API_ERROR_BODY_MAX = 500;

export class ApiError extends Error {
  readonly status: number;
  readonly body: string;
  // The body's `error`, when it is JSON naming one.
  readonly code: string | null;
  constructor(status: number, body: string) {
    super(
      `api ${status}: ${body.length > API_ERROR_BODY_MAX ? `${body.slice(0, API_ERROR_BODY_MAX)}…` : body}`,
    );
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
    this.code = errorCodeOf(body);
  }
}

function errorCodeOf(body: string): string | null {
  try {
    const parsed: unknown = JSON.parse(body);
    const code: unknown =
      typeof parsed === 'object' && parsed !== null ? Reflect.get(parsed, 'error') : null;
    return typeof code === 'string' ? code : null;
  } catch {
    return null;
  }
}

// A create the api refused because the platform failed its room has kept nothing (D16), so it is sent once more, the
// same id and body, after its Retry-After (docs/specs/015-api/cli.md E25).
export const CREATE_RETRY_MAX_WAIT_MS = 10_000;
export const CREATE_RETRY_DEFAULT_WAIT_MS = 5_000;
const CREATES_PATH = '/documents';
const ROOM_UNAVAILABLE = 'room_unavailable';

// The id a create names, or null when the call is no create, or one without an id (never sent again).
function createdId(path: string, init: RequestInit): string | null {
  if (path !== CREATES_PATH || (init.method ?? 'GET').toUpperCase() !== 'POST') return null;
  if (typeof init.body !== 'string') return null;
  try {
    const id: unknown = Reflect.get(Object(JSON.parse(init.body)), 'id');
    return typeof id === 'string' && id ? id : null;
  } catch {
    return null;
  }
}

function retryWaitMs(res: Response): number {
  const seconds = Number(res.headers.get('Retry-After') ?? NaN);
  if (!Number.isFinite(seconds) || seconds < 0) return CREATE_RETRY_DEFAULT_WAIT_MS;
  return Math.min(seconds * 1_000, CREATE_RETRY_MAX_WAIT_MS);
}

const timer = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function createApiClient(options: ApiClientOptions): ApiClient {
  const once = (path: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    for (const [key, value] of Object.entries(options.headers())) headers.set(key, value);
    if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
    const signal = options.timeoutMs ? AbortSignal.timeout(options.timeoutMs) : init.signal;
    return options.fetch(
      new Request(`${options.baseUrl}${path}`, { ...init, headers, ...(signal ? { signal } : {}) }),
    );
  };
  const raw = async (path: string, init: RequestInit = {}) => {
    const res = await once(path, init);
    const id = res.status === 503 ? createdId(path, init) : null;
    if (id === null) return res;
    const code = errorCodeOf(
      await res
        .clone()
        .text()
        .catch(() => ''),
    );
    if (code !== ROOM_UNAVAILABLE) return res;
    const waitMs = retryWaitMs(res);
    options.onFailure?.(`Http${res.status}`);
    console.warn(`[api-client] create retried after room_unavailable id=${id} wait_ms=${waitMs}`);
    await (options.wait ?? timer)(waitMs);
    return once(path, init);
  };
  const ok = async (path: string, init?: RequestInit) => {
    let res: Response;
    try {
      res = await raw(path, init);
    } catch (err) {
      options.onFailure?.('Internal');
      throw err;
    }
    if (!res.ok) {
      if (res.status >= 500) options.onFailure?.(`Http${res.status}`);
      const body = await res.text().catch(() => '');
      throw new ApiError(res.status, body);
    }
    return res;
  };
  return {
    fetch: raw,
    json: async <T>(path: string, init?: RequestInit) => (await (await ok(path, init)).json()) as T,
    text: async (path, init) => {
      const res = await ok(path, init);
      return { body: await res.text(), etag: res.headers.get('ETag'), headers: res.headers };
    },
  };
}

// Anonymous telemetry to the api's public `/api/events`: no Authorization, never throws into the caller.
export async function postEvents(
  baseUrl: string,
  fetch: ApiClientOptions['fetch'],
  events: readonly { category: string; action: string; type: string }[],
  extraHeaders: Record<string, string> = {},
  // Abandons the send, as the CLI does after TELEMETRY_FLUSH_TIMEOUT_MS.
  signal?: AbortSignal,
): Promise<void> {
  try {
    await fetch(
      new Request(`${baseUrl}/events`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...extraHeaders },
        body: JSON.stringify({ events }),
        ...(signal ? { signal } : {}),
      }),
    );
  } catch {
    // Telemetry never fails a command or a tool.
  }
}
