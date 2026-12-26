// Whether an op the room relays locks or unlocks its tab (docs/specs/006-document/locked-tabs.md): the live tab kinds
// take what was on its way as a lock went out, so they hear of it here, before the save that stores it.
type Named = { kind?: unknown; tabId?: unknown; patch?: unknown; clear?: unknown; tab?: unknown };

const fieldsOf = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};

export function lockOf(op: unknown): { tabId: string; locked: boolean } | null {
  const { kind, tabId, patch, clear, tab } = fieldsOf(op) as Named;
  if (typeof tabId !== 'string') return null;
  if (kind === 'tab') return { tabId, locked: fieldsOf(tab).locked === true };
  if (kind !== 'tab-meta') return null;
  if (Array.isArray(clear) && clear.includes('locked')) return { tabId, locked: false };
  const set = fieldsOf(patch);
  return Object.hasOwn(set, 'locked') ? { tabId, locked: set.locked === true } : null;
}
