// Asking the browser to keep this site's storage (docs/specs/006-document/offline-mode.md "Durability honesty"), which
// lowers the chance that it clears it when the disk runs full. The one place that asks: a document in This Browser that
// holds something, and a file kept for one.
import { debugLog } from '@/lib/debug-log';
import { readLocalStorageSafe, writeLocalStorageSafe } from '@/lib/local-storage-safe';
import { reviewUnvisitedDeletion } from './unvisited-deletion';

const ASKED_AT_KEY = 'livedoc:v2:storage-asked-at';
// Firefox puts the question to the person, so one who waved it away is left alone for a while; Chromium and WebKit
// decide by themselves, and may decide otherwise later. Safe range: a week to a year.
const ASK_AGAIN_MS = 30 * 86_400_000;

let asked: Promise<boolean> | null = null;

/** Whether the browser keeps this site's storage, asking it once a page. Never rejects. */
export function askToKeepStorage(): Promise<boolean> {
  return (asked ??= ask());
}

async function ask(): Promise<boolean> {
  const storage = typeof navigator === 'undefined' ? undefined : navigator.storage;
  if (typeof storage?.persist !== 'function') return false;
  try {
    if (await storage.persisted?.()) return true;
    if (Date.now() - Number(readLocalStorageSafe(ASKED_AT_KEY) ?? 0) < ASK_AGAIN_MS) return false;
    writeLocalStorageSafe(ASKED_AT_KEY, String(Date.now()));
    const kept = await storage.persist();
    debugLog(`[browser-storage] asked_to_keep kept=${kept}`);
    if (kept) reviewUnvisitedDeletion();
    return kept;
  } catch (err) {
    console.warn('[browser-storage] ask_to_keep_failed', err);
    return false;
  }
}
