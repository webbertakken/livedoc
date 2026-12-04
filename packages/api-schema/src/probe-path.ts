// Probe paths (docs/specs/016-platform/worker-issues.md "Probe answers"): the one matcher that tells whether a request
// path asks for what a vulnerability scan probes for, by Cloudflare's family names. The api and the mcp record every
// `2xx` they give such a path; their tests and the receiver's read the same families.

export const PROBE_FAMILIES = ['source-control', 'debug-endpoints', 'secret-files'] as const;
export type ProbeFamily = (typeof PROBE_FAMILIES)[number];

// What each family's paths contain, lower case; the first family a path matches names it. Mirrors the docs.nu zone's
// firewall rule (docs/specs/016-platform/vulnerability-scans.md "The rule") for the families a worker could leak.
const PROBE_PARTS: Readonly<Record<ProbeFamily, readonly string[]>> = {
  'source-control': ['/.git', '/.svn', '/.hg'],
  'debug-endpoints': ['phpinfo', '/actuator', '/_profiler', '/debug/', '/_ignition', '/telescope'],
  'secret-files': [
    '/.aws',
    '/.docker',
    '/.npmrc',
    '/.netrc',
    '/.pypirc',
    '/.s3cfg',
    '/.config/',
    '/.gem/',
    '/.vscode/',
    '/.ssh/',
    '/.htpasswd',
    '/.ftpconfig',
    '/.ds_store',
    '/..',
    'credentials',
    'secrets.',
    'secret_token',
    'private-key',
    '.env',
    '.sql',
    '.log',
    '.inc',
    '.axd',
    'web.config',
  ],
};

// How many times a path is decoded: probes send `%2e` and `%252e`, and a third layer costs nothing.
const DECODE_ROUNDS = 3;

function decoded(path: string): string {
  let current = path;
  for (let round = 0; round < DECODE_ROUNDS; round += 1) {
    let next: string;
    try {
      next = decodeURIComponent(current);
    } catch {
      return current;
    }
    if (next === current) return current;
    current = next;
  }
  return current;
}

// The probe family a request path names, or null for a path no probe asks for.
export function probeFamilyOf(path: string): ProbeFamily | null {
  const read = decoded(path).toLowerCase();
  return (
    PROBE_FAMILIES.find((family) => PROBE_PARTS[family].some((part) => read.includes(part))) ?? null
  );
}

// The workers that record their probe answers.
export type ProbeAnswerWorker = 'api' | 'mcp';

// How much of a path a log line keeps.
const LOGGED_PATH_MAX = 200;

// A CORS preflight answers with headers alone, never a file: no probe answer.
const PREFLIGHT = 'OPTIONS';

const isSuccess = (status: number) => status >= 200 && status < 300;

// A `2xx` given to a probe path, logged at warn and counted (docs/specs/016-platform/worker-issues.md "Probe
// answers"), a preflight apart; anything else is no probe answer, and nothing happens. True when the answer was counted. Never throws:
// a count that fails is logged at error, which Workers Issues raises as an issue of its own.
export async function recordProbeAnswer(answer: {
  worker: ProbeAnswerWorker;
  method: string;
  url: string;
  status: number;
  count: () => Promise<void>;
}): Promise<boolean> {
  if (!isSuccess(answer.status) || answer.method.toUpperCase() === PREFLIGHT) return false;
  const { host, pathname } = new URL(answer.url);
  const family = probeFamilyOf(pathname);
  if (!family) return false;
  console.warn('[probe-answers] probe.answered', {
    worker: answer.worker,
    family,
    host,
    path: pathname.slice(0, LOGGED_PATH_MAX),
    status: answer.status,
  });
  try {
    await answer.count();
    return true;
  } catch (error) {
    console.error('[probe-answers] probe.unrecorded', {
      worker: answer.worker,
      family,
      why: String(error).slice(0, LOGGED_PATH_MAX),
    });
    return false;
  }
}
