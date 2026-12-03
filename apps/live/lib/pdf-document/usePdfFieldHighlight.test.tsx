// @vitest-environment jsdom
// docs/specs/035-pdf-documents/fields.md "Filling" (Highlight fields: a person's setting, on until turned off, from
// Tools > Fill in, ⇧L on the pages or Settings; shown wherever fields take values), "Telemetry and observability"
// (counted before it is kept).
import { act, renderHook } from '@testing-library/react';
import type { KeyboardEvent } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { track } from '@/lib/telemetry';
import {
  PREFERENCES_CHANGED_EVENT,
  readUserPreferences,
  writeUserPreferences,
} from '@/lib/user-preferences';
import { FILL_IN_HIGHLIGHT_FIELDS } from './pdf-menus';
import { usePdfFieldHighlight } from './usePdfFieldHighlight';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

beforeEach(() => {
  localStorage.clear();
  vi.mocked(track).mockClear();
});

const render = (filling = true, onProblem = vi.fn()) =>
  renderHook(
    ({ filling }: { filling: boolean }) =>
      usePdfFieldHighlight({ ownerId: null, filling, onProblem }),
    { initialProps: { filling } },
  );

const key = (key: string, more: Partial<KeyboardEvent> = {}) =>
  ({
    key,
    shiftKey: true,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    preventDefault: vi.fn(),
    ...more,
  }) as unknown as KeyboardEvent<HTMLElement>;

describe('Highlight fields', () => {
  it('is on until turned off, wherever fields take values', () => {
    const { result } = render();
    expect(result.current.on).toBe(true);
    expect(result.current.actions[FILL_IN_HIGHLIGHT_FIELDS]?.checked).toBe(true);
  });

  it('shows nothing, and offers nothing, where fields take no values', () => {
    const { result } = render(false);
    expect(result.current.on).toBe(false);
    expect(result.current.actions[FILL_IN_HIGHLIGHT_FIELDS]).toBeUndefined();
    expect(result.current.onKey(key('L'))).toBe(false);
  });

  it('turns off and on from its item, counted before it is kept', () => {
    const { result } = render();
    act(() => result.current.actions[FILL_IN_HIGHLIGHT_FIELDS]!.run());
    expect(track).toHaveBeenLastCalledWith('Pdf', 'Toggled', 'FieldHighlightOff');
    expect(readUserPreferences().pdfHighlightFields).toBe(false);
    expect(result.current.on).toBe(false);
    act(() => result.current.actions[FILL_IN_HIGHLIGHT_FIELDS]!.run());
    expect(track).toHaveBeenLastCalledWith('Pdf', 'Toggled', 'FieldHighlightOn');
    expect(result.current.on).toBe(true);
  });

  // keyboard-shortcuts.md "Fields": ⇧L, Acrobat's.
  it('turns with ⇧L, and with no other key', () => {
    const { result } = render();
    const shiftL = key('L');
    let taken = false;
    act(() => {
      taken = result.current.onKey(shiftL);
    });
    expect(taken).toBe(true);
    expect(shiftL.preventDefault).toHaveBeenCalled();
    expect(result.current.on).toBe(false);
    expect(result.current.onKey(key('l', { shiftKey: false }))).toBe(false);
    expect(result.current.onKey(key('L', { metaKey: true }))).toBe(false);
  });

  it('follows a flip made in Settings without a reload', () => {
    const { result } = render();
    act(() => {
      writeUserPreferences({ ...readUserPreferences(), pdfHighlightFields: false }, null);
      window.dispatchEvent(new Event(PREFERENCES_CHANGED_EVENT));
    });
    expect(result.current.on).toBe(false);
  });
});
