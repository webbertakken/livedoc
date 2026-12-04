// Remembered entries (docs/specs/035-pdf-documents/fields.md "Filling", "remembered-entries"): what a person typed into
// single-line text fields, kept in this browser under their own key and offered on a field of the same full name
// later, the latest first. Kept only while they turn it on; numbers only where they also turn those on.
import {
  PDF_REMEMBERED_NAMES_MAX,
  PDF_REMEMBERED_VALUE_MAX_CHARS,
  PDF_REMEMBERED_VALUES_PER_NAME,
  type PageField,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';

/** Where one person's remembered entries are kept in this browser: the prefix, then their key. */
export const PDF_REMEMBERED_ENTRIES_PREFIX = 'livedoc:v2:pdf-form-entries:';

/** Told on the page whenever its person's entries are kept or forgotten here. */
export const PDF_REMEMBERED_ENTRIES_CHANGED = 'livedoc:pdf-form-entries-changed';

const told = () => {
  if (typeof window !== 'undefined')
    window.dispatchEvent(new Event(PDF_REMEMBERED_ENTRIES_CHANGED));
};

/** Each field name's entries, the latest first; the names in the order they were last used, the oldest first. */
export type RememberedEntries = Readonly<Record<string, readonly string[]>>;

const NONE: readonly string[] = [];

/** A value with a digit and no letter (default). */
export const isNumberEntry = (value: string): boolean => /\d/.test(value) && !/\p{L}/u.test(value);

/** Whether a field's value may be remembered and offered: a single-line text field, never a password's. */
export const remembersEntries = (field: PageField): boolean =>
  field.type === 'text' && !field.multiline && !field.password;

/** `entries` with `value` kept for `name`: the latest first, the name last used; null where it is not kept. */
export function keepEntry(
  entries: RememberedEntries,
  name: string,
  value: string,
  numbers: boolean,
): RememberedEntries | null {
  const trimmed = value.trim();
  if (trimmed === '' || value.length > PDF_REMEMBERED_VALUE_MAX_CHARS) return null;
  if (!numbers && isNumberEntry(value)) return null;
  const values = [value, ...(entries[name] ?? NONE).filter((kept) => kept !== value)];
  // The name used now goes last; the one used longest ago goes first once there are too many.
  const others = Object.keys(entries).filter((other) => other !== name);
  const kept = others.slice(Math.max(0, others.length - (PDF_REMEMBERED_NAMES_MAX - 1)));
  return {
    ...Object.fromEntries(kept.map((other) => [other, entries[other]!])),
    [name]: values.slice(0, PDF_REMEMBERED_VALUES_PER_NAME),
  };
}

/** What is offered on a field named `name`: what was kept for it, but the value it holds. */
export const offeredEntries = (
  entries: RememberedEntries,
  name: string,
  holding: string,
): readonly string[] => (entries[name] ?? NONE).filter((value) => value !== holding);

/** The entries a stored text holds: names to lists of strings; anything else is unreadable. */
export function parseEntries(text: string): RememberedEntries | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
  const entries: Record<string, string[]> = {};
  for (const [name, values] of Object.entries(parsed)) {
    if (!Array.isArray(values) || !values.every((value) => typeof value === 'string')) return null;
    entries[name] = values.slice(0, PDF_REMEMBERED_VALUES_PER_NAME);
  }
  return entries;
}

export type RememberedEntriesStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** One person's remembered entries in this browser's storage; nothing where the browser keeps none. */
export function rememberedEntriesStore(storage: RememberedEntriesStorage | null, person: string) {
  const key = `${PDF_REMEMBERED_ENTRIES_PREFIX}${person}`;
  const read = (): RememberedEntries => {
    const text = storage?.getItem(key) ?? null;
    if (text === null) return {};
    const entries = parseEntries(text);
    if (entries) return entries;
    debugLog(`[pdf] entries-unreadable`);
    storage?.removeItem(key);
    return {};
  };
  return {
    read,
    /** Keeps `value` for `name`; false where it is not kept. */
    keep: (name: string, value: string, numbers: boolean): boolean => {
      const next = keepEntry(read(), name, value, numbers);
      if (!next || !storage) return false;
      try {
        storage.setItem(key, JSON.stringify(next));
        told();
        return true;
      } catch (error) {
        debugLog(`[pdf] entries-unkept`, String(error));
        return false;
      }
    },
    /** Forgets every entry kept; how many names went. */
    forget: (): number => {
      const names = Object.keys(read()).length;
      storage?.removeItem(key);
      debugLog(`[pdf] entries-forgotten names=${names}`);
      told();
      return names;
    },
  };
}

/** The browser's own storage, or null where it keeps it from the page. */
export function rememberedEntriesStorage(): RememberedEntriesStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}
