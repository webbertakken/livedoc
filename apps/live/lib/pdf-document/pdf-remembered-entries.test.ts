// docs/specs/035-pdf-documents/fields.md "Filling" (remembered entries): kept per person in this browser, a single-line
// text field's typed value, numbers only where asked, the latest first, limited, forgotten whole.
import { describe, expect, it } from 'vitest';
import {
  PDF_REMEMBERED_NAMES_MAX,
  PDF_REMEMBERED_VALUE_MAX_CHARS,
  PDF_REMEMBERED_VALUES_PER_NAME,
  type PageField,
} from '@livedoc/pdf-documents';
import { PDF_REMEMBERED_ENTRIES_PREFIX } from '@/lib/account-keepings';
import {
  isNumberEntry,
  keepEntry,
  offeredEntries,
  rememberedEntriesStore,
  remembersEntries,
  type RememberedEntriesStorage,
} from './pdf-remembered-entries';

function memStorage(): RememberedEntriesStorage & { items: Map<string, string> } {
  const items = new Map<string, string>();
  return {
    items,
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
  };
}

const text = (over: Partial<PageField> = {}) =>
  ({ type: 'text', multiline: false, password: false, ...over }) as PageField;

describe('remembered entries', () => {
  it('remembers single-line text fields only, never a password', () => {
    expect(remembersEntries(text())).toBe(true);
    expect(remembersEntries(text({ multiline: true }))).toBe(false);
    expect(remembersEntries(text({ password: true }))).toBe(false);
    expect(remembersEntries(text({ type: 'dropdown' }))).toBe(false);
  });

  // "A number is a value with a digit and no letter"
  it('reads a value with a digit and no letter as a number', () => {
    expect(isNumberEntry('+31 6 1234 5678')).toBe(true);
    expect(isNumberEntry('12/03/2026')).toBe(true);
    expect(isNumberEntry('Flat 2')).toBe(false);
    expect(isNumberEntry('Ada')).toBe(false);
  });

  it('keeps the latest first, once, and numbers only where asked', () => {
    let kept = keepEntry({}, 'name', 'Ada', false)!;
    kept = keepEntry(kept, 'name', 'Bo', false)!;
    kept = keepEntry(kept, 'name', 'Ada', false)!;
    expect(kept).toEqual({ name: ['Ada', 'Bo'] });
    expect(keepEntry(kept, 'phone', '0612345678', false)).toBeNull();
    expect(keepEntry(kept, 'phone', '0612345678', true)).toMatchObject({ phone: ['0612345678'] });
  });

  it('keeps neither an empty value nor one too long', () => {
    expect(keepEntry({}, 'name', '  ', true)).toBeNull();
    expect(keepEntry({}, 'name', 'x'.repeat(PDF_REMEMBERED_VALUE_MAX_CHARS + 1), true)).toBeNull();
    expect(keepEntry({}, 'name', 'x'.repeat(PDF_REMEMBERED_VALUE_MAX_CHARS), true)).not.toBeNull();
  });

  it('keeps at most so many values a name, and so many names, the one used longest ago going first', () => {
    let kept = {};
    for (let i = 0; i <= PDF_REMEMBERED_VALUES_PER_NAME; i += 1)
      kept = keepEntry(kept, 'n', `v${i}`, false)!;
    expect(offeredEntries(kept, 'n', '')).toHaveLength(PDF_REMEMBERED_VALUES_PER_NAME);
    expect(offeredEntries(kept, 'n', '')[0]).toBe(`v${PDF_REMEMBERED_VALUES_PER_NAME}`);
    let names = {};
    for (let i = 0; i < PDF_REMEMBERED_NAMES_MAX; i += 1)
      names = keepEntry(names, `f${i}`, 'x', false)!;
    names = keepEntry(names, 'f0', 'again', false)!;
    names = keepEntry(names, 'new', 'x', false)!;
    expect(Object.keys(names)).toHaveLength(PDF_REMEMBERED_NAMES_MAX);
    expect(Object.keys(names)).not.toContain('f1');
    expect(Object.keys(names)).toContain('f0');
  });

  it('offers what was kept for the same full name, but the value held', () => {
    const kept = { name: ['Ada', 'Bo'] };
    expect(offeredEntries(kept, 'name', 'Ada')).toEqual(['Bo']);
    expect(offeredEntries(kept, 'other.name', '')).toEqual([]);
  });
});

describe('a person’s remembered entries in this browser', () => {
  // "under the person's own key ... another person here is offered nothing"
  it('keeps each person’s apart, and forgets them whole', () => {
    const storage = memStorage();
    const ada = rememberedEntriesStore(storage, 'ada');
    const bo = rememberedEntriesStore(storage, 'bo');
    expect(ada.keep('name', 'Ada', false)).toBe(true);
    expect(bo.read()).toEqual({});
    expect(ada.read()).toEqual({ name: ['Ada'] });
    expect([...storage.items.keys()]).toEqual([`${PDF_REMEMBERED_ENTRIES_PREFIX}ada`]);
    expect(ada.forget()).toBe(1);
    expect(ada.read()).toEqual({});
  });

  it('empties a store it cannot read', () => {
    const storage = memStorage();
    storage.setItem(`${PDF_REMEMBERED_ENTRIES_PREFIX}ada`, '{"name":[1]}');
    expect(rememberedEntriesStore(storage, 'ada').read()).toEqual({});
    expect(storage.items.size).toBe(0);
    storage.setItem(`${PDF_REMEMBERED_ENTRIES_PREFIX}ada`, 'not json');
    expect(rememberedEntriesStore(storage, 'ada').read()).toEqual({});
  });

  it('says a value the browser would not keep is not kept', () => {
    const storage = memStorage();
    storage.setItem = () => {
      throw new Error('quota');
    };
    expect(rememberedEntriesStore(storage, 'ada').keep('name', 'Ada', false)).toBe(false);
    expect(rememberedEntriesStore(null, 'ada').keep('name', 'Ada', false)).toBe(false);
  });
});
