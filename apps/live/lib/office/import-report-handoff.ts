// The import report's way to the document a file made (docs/specs/029-sheets/files-and-print.md "The import report",
// D120; docs/specs/034-text-documents/files-and-print.md "Import report"): File › Open goes to the new document with a
// page load, so the report waits in sessionStorage under the document's id until the person closes it, so it shows
// once. A spreadsheet's waits with its lines already worded; a text document's waits with none, as the document
// holds its own report and the wait only says that this person opened the file.
import { debugLog } from '@/lib/debug-log';

/**
 * A report waiting to be shown: the document's name and the lines to list (none: the document holds them), and whether
 * the file was imported into a document already open rather than opened as a new one.
 */
export type KeptImportReport = { name: string; lines: string[]; imported?: true };

const KEY = (documentId: string) => `livedoc:import-report:${documentId}`;
const listeners = new Set<() => void>();

/** Leave the report for the document `documentId`; a page that refuses storage shows none, and says so. */
export function keepImportReport(documentId: string, report: KeptImportReport): void {
  try {
    sessionStorage.setItem(KEY(documentId), JSON.stringify(report));
  } catch (error) {
    debugLog('[office] import report not kept', { error: String(error) });
    return;
  }
  // A document already open shows it at once.
  for (const listener of listeners) listener();
}

const isReport = (value: unknown): value is KeptImportReport => {
  if (typeof value !== 'object' || value === null) return false;
  const { name, lines, imported } = value as Partial<Record<keyof KeptImportReport, unknown>>;
  return (
    typeof name === 'string' &&
    (imported === undefined || imported === true) &&
    Array.isArray(lines) &&
    lines.every((line) => typeof line === 'string')
  );
};

function parsed(stored: string, documentId: string): KeptImportReport | null {
  try {
    const value: unknown = JSON.parse(stored);
    if (isReport(value)) return value;
  } catch {
    // Not JSON: as any value not of this shape, logged below.
  }
  debugLog('[office] import report unreadable', { documentId });
  return null;
}

// The last value read, so a render reads the same report until the stored one changes.
let last: { key: string; stored: string | null; report: KeptImportReport | null } | null = null;

/** The report waiting for `documentId`, or null: the same object while it waits (a store's snapshot). */
export function waitingImportReport(documentId: string): KeptImportReport | null {
  const key = KEY(documentId);
  let stored: string | null;
  try {
    stored = sessionStorage.getItem(key);
  } catch {
    // Storage refused: nothing waits here, as nothing could be left.
    return null;
  }
  if (last?.key !== key || last.stored !== stored)
    last = { key, stored, report: stored === null ? null : parsed(stored, documentId) };
  return last.report;
}

/** The report closed: it shows no more. */
export function dismissImportReport(documentId: string): void {
  try {
    sessionStorage.removeItem(KEY(documentId));
  } catch (error) {
    debugLog('[office] import report not dismissed', { error: String(error) });
  }
  last = null;
  for (const listener of listeners) listener();
}

/** Called when a report is kept or closed. */
export function subscribeImportReports(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
