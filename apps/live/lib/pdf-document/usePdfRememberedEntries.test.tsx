// @vitest-environment jsdom
// docs/specs/035-pdf-documents/fields.md "Filling" (remembered entries): off until the person turns it on; on, a single-
// line text field's value is kept for this person and offered again; numbers only with Remember Numbers; turned off,
// nothing is offered and what is kept stays; forgotten in Settings, nothing is offered here at once.
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { FieldBehaviour, type PageField } from '@livedoc/pdf-documents';
import { readUserPreferences, writeUserPreferences } from '@/lib/user-preferences';
import { rememberedEntriesStorage, rememberedEntriesStore } from './pdf-remembered-entries';
import { usePdfRememberedEntries } from './usePdfRememberedEntries';

beforeEach(() => localStorage.clear());

const field = (name: string, rest: Partial<PageField> = {}) =>
  ({
    name,
    type: 'text',
    multiline: false,
    password: false,
    behaviour: FieldBehaviour.none(),
    ...rest,
  }) as PageField;

const turn = (pdfRememberEntries: boolean, pdfRememberNumbers = false) =>
  act(() =>
    writeUserPreferences(
      { ...readUserPreferences(), pdfRememberEntries, pdfRememberNumbers },
      null,
    ),
  );

describe('usePdfRememberedEntries', () => {
  it('keeps and offers nothing until it is turned on', () => {
    const { result } = renderHook(() => usePdfRememberedEntries('ada'));
    act(() => result.current.remember(field('name'), 'Ada'));
    expect(result.current.offered(field('name'), '')).toBeUndefined();
    expect(rememberedEntriesStore(rememberedEntriesStorage(), 'ada').read()).toEqual({});
  });

  it('keeps a value and offers it on a field of the same name, never on a password field', () => {
    const { result } = renderHook(() => usePdfRememberedEntries('ada'));
    turn(true);
    act(() => result.current.remember(field('name'), 'Ada'));
    act(() => result.current.remember(field('pin', { password: true }), 'secret'));
    expect(result.current.offered(field('name'), '')).toEqual(['Ada']);
    expect(result.current.offered(field('name'), 'Ada')).toBeUndefined();
    expect(result.current.offered(field('name', { multiline: true }), '')).toBeUndefined();
    expect(rememberedEntriesStore(rememberedEntriesStorage(), 'ada').read()).toEqual({
      name: ['Ada'],
    });
  });

  it('keeps numbers only with Remember Numbers', () => {
    const { result } = renderHook(() => usePdfRememberedEntries('ada'));
    turn(true);
    act(() => result.current.remember(field('phone'), '0612345678'));
    expect(result.current.offered(field('phone'), '')).toBeUndefined();
    turn(true, true);
    act(() => result.current.remember(field('phone'), '0612345678'));
    expect(result.current.offered(field('phone'), '')).toEqual(['0612345678']);
  });

  it('offers nothing turned off, keeping what is kept, and nothing once forgotten', () => {
    const { result } = renderHook(() => usePdfRememberedEntries('ada'));
    turn(true);
    act(() => result.current.remember(field('name'), 'Ada'));
    turn(false);
    expect(result.current.offered(field('name'), '')).toBeUndefined();
    turn(true);
    expect(result.current.offered(field('name'), '')).toEqual(['Ada']);
    act(() => void rememberedEntriesStore(rememberedEntriesStorage(), 'ada').forget());
    expect(result.current.offered(field('name'), '')).toBeUndefined();
  });

  it('offers one person nothing of another’s', () => {
    turn(true);
    rememberedEntriesStore(rememberedEntriesStorage(), 'bo').keep('name', 'Bo', false);
    const { result } = renderHook(() => usePdfRememberedEntries('ada'));
    expect(result.current.offered(field('name'), '')).toBeUndefined();
    const nobody = renderHook(() => usePdfRememberedEntries(null));
    act(() => nobody.result.current.remember(field('name'), 'X'));
    expect(nobody.result.current.offered(field('name'), '')).toBeUndefined();
  });
});
