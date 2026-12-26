// The custom stamps and drawn signatures kept in this browser (docs/specs/035-pdf-documents/custom-stamps.md "Where
// they are kept"): their records alone, newest first, in `localStorage`; each picture is a blob in this browser's store,
// named here so it is never forgotten while its stamp is kept (offline-blobs.ts). One that does not read back is left out.
import { CustomStamp, type CustomStampRecord } from '@livedoc/pdf-documents';
import { debugLog } from '../debug-log';
import { readLocalStorageSafe, safeJson, storedRecord } from '../local-storage-safe';

const KEY = 'livedoc:v2:kept-stamps';

const isTime = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function stampOf(raw: unknown): CustomStampRecord | null {
  const kept = storedRecord(raw);
  const read = CustomStamp.input(raw);
  if (!kept || !read.ok || !isTime(kept.createdAt) || !isTime(kept.updatedAt)) return null;
  return { ...read.value, createdAt: kept.createdAt, updatedAt: kept.updatedAt };
}

/** Every stamp kept in this browser, drawn signatures too. */
export function offlineStamps(): readonly CustomStampRecord[] {
  const stored = readLocalStorageSafe(KEY);
  if (stored === null) return [];
  const raw = safeJson(stored);
  const list = Array.isArray(raw) ? (raw as unknown[]) : [];
  const stamps = list.flatMap((entry) => stampOf(entry) ?? []);
  if (!Array.isArray(raw) || stamps.length < list.length)
    debugLog(`[pdf] kept-stamps-unread count=${list.length - stamps.length}`);
  return stamps;
}

export const isOfflineStamp = (id: string): boolean => offlineStamps().some((s) => s.id === id);

/** Writes them all; throws where the browser will not, so nobody is told a stamp is kept that is not. */
export function writeOfflineStamps(stamps: readonly CustomStampRecord[]): void {
  localStorage.setItem(KEY, JSON.stringify(stamps));
}
