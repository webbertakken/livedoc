// What Google asks of "Open with" and what comes of it (docs/specs/022-drive-mirror/drive-mirror.md, "Open with"). A
// leaf: all that /drive/open knows before it has a token (docs/specs/016-platform/web-performance.md).
import { isDriveFileId } from '@livedoc/api-schema';

export type OpenWithState = { fileId: string; resourceKey?: string };

// Google's `state` query value: `{"ids":["ID"],"resourceKeys":{...},"action":"open",...}`.
// Untrusted: only a well-formed open of one Drive id is accepted.
export function parseOpenState(search: string): OpenWithState | null {
  const raw = new URLSearchParams(search).get('state');
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const s = parsed as { ids?: unknown; action?: unknown; resourceKeys?: unknown };
  if (s.action !== 'open' || !Array.isArray(s.ids) || !isDriveFileId(s.ids[0])) return null;
  const fileId = s.ids[0];
  const keys =
    s.resourceKeys && typeof s.resourceKeys === 'object'
      ? (s.resourceKeys as Record<string, unknown>)
      : {};
  const key = keys[fileId];
  return typeof key === 'string' && key ? { fileId, resourceKey: key } : { fileId };
}

export type OpenWithImportReason = 'no-access' | 'foreign' | 'no-id' | 'copy';

export type OpenWithOutcome =
  | { kind: 'open'; documentId: string }
  | { kind: 'import'; reason: OpenWithImportReason; name: string }
  | { kind: 'error'; reason: 'unreadable' | 'not-livedoc' };

// The telemetry type of an outcome (docs/specs/022-drive-mirror/drive-mirror.md, "Telemetry").
export function openWithTelemetryType(
  outcome: OpenWithOutcome,
): 'Opened' | 'ImportOffered' | 'Error' {
  return outcome.kind === 'open' ? 'Opened' : outcome.kind === 'import' ? 'ImportOffered' : 'Error';
}
