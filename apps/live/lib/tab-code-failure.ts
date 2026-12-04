// A tab's code that failed a load something waited on (docs/specs/017-telemetry/telemetry.md
// "TabCode.<Kind>.<Class>.<Build>"): the canvas's, an element kind family's or a surface's. Its loader catches the
// failure and shows it ("This tab couldn't load."), so no uncaught event would carry it: it is tracked here, in fixed
// tokens only, and added to a bug report's Recent errors (docs/specs/016-platform/bug-reports.md "Context").
import { recordClientError } from '@/lib/bug-report/recent-errors';
import { EDITOR_BUILD_ID } from '@/lib/server-release';
import { isChunkLoadError } from '@/lib/stale-chunks';
import { track } from '@/lib/telemetry';

export type TabCodeKind = 'Canvas' | 'Family' | 'Text' | 'Sheet' | 'Pdf';
export type TabCodeFailureClass = 'ModuleMissing' | 'ChunkLoad' | 'Timeout' | 'Other';

/** How many events of one type a page load sends at most, as the other error events (default). */
export const TAB_CODE_FAILURE_CAP = 10;

const MODULE_MISSING = /module factory is not available/i;

export function tabCodeFailureClass(error: unknown): TabCodeFailureClass {
  if (!(error instanceof Error)) return 'Other';
  if (MODULE_MISSING.test(error.message)) return 'ModuleMissing';
  if (isChunkLoadError(error)) return 'ChunkLoad';
  if (error.name === 'TimeoutError') return 'Timeout';
  return 'Other';
}

/** The event's type: the kind, the class, and the build it shipped in (its first 7 characters), never a message. */
export function tabCodeFailureType(
  kind: TabCodeKind,
  error: unknown,
  build: string | null,
): string {
  const shortBuild = build && /^[0-9a-f]{7,}$/i.test(build) ? build.slice(0, 7) : 'dev';
  return `TabCode.${kind}.${tabCodeFailureClass(error)}.${shortBuild}`;
}

type Deps = {
  track: (category: 'Error', action: 'Client', type: string) => void;
  record: typeof recordClientError;
  build: string | null;
};

const sent = new Map<string, number>();

export function reportTabCodeFailure(
  kind: TabCodeKind,
  error: unknown,
  deps: Partial<Deps> = {},
): void {
  const type = tabCodeFailureType(
    kind,
    error,
    deps.build === undefined ? EDITOR_BUILD_ID : deps.build,
  );
  const count = sent.get(type) ?? 0;
  if (count >= TAB_CODE_FAILURE_CAP) return;
  sent.set(type, count + 1);
  (deps.track ?? track)('Error', 'Client', type);
  (deps.record ?? recordClientError)(
    'code',
    `${kind} code failed to load: ${error instanceof Error ? error.message : String(error)}`,
  );
}

export function resetTabCodeFailuresForTests(): void {
  sent.clear();
}
