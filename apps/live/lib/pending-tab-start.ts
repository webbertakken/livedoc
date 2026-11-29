// Something /new leaves for the editor to start on a tab once it opens (a form template's starter, a companion
// template's spreadsheet): kept in sessionStorage under the tab's id, as /new hands over to the editor with a page
// load, so it lives for this browser tab only; a memory copy covers storage refused. Taken once.

export type PendingTabStarts = {
  mark: (tabId: string, value: string) => void;
  /** The value waiting for `tabId`, taken (so it starts once), or null. */
  take: (tabId: string) => string | null;
  /** Whether a value waits for `tabId`, without taking it. */
  has: (tabId: string) => boolean;
};

/** A store of values waiting for tabs, under `livedoc:<name>:<tabId>`. */
export function pendingTabStarts(name: string): PendingTabStarts {
  const key = (tabId: string) => `livedoc:${name}:${tabId}`;
  const memory = new Map<string, string>();
  return {
    mark(tabId, value) {
      memory.set(tabId, value);
      try {
        sessionStorage.setItem(key(tabId), value);
      } catch {
        // Storage refused: the memory copy serves this page.
      }
    },
    take(tabId) {
      let stored: string | null = null;
      try {
        stored = sessionStorage.getItem(key(tabId));
        sessionStorage.removeItem(key(tabId));
      } catch {
        // Storage refused: the memory copy, if any.
      }
      const held = memory.get(tabId) ?? stored;
      memory.delete(tabId);
      return held || null;
    },
    has(tabId) {
      if (memory.has(tabId)) return true;
      try {
        return sessionStorage.getItem(key(tabId)) !== null;
      } catch {
        return false;
      }
    },
  };
}
