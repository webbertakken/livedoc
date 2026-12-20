// @vitest-environment jsdom
// docs/specs/035-pdf-documents/fields.md "Filling" (tab order across pages): every page's fields read once a file
// while they are wanted, none for a file with no form, a failure logged.
import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PageField } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { usePdfFormFields } from './usePdfFormFields';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
afterEach(() => vi.mocked(debugLog).mockClear());

const named = (name: string) => ({ name }) as PageField;
const engineOf = (pages: readonly (readonly PageField[])[]) => ({
  fields: vi.fn(async (index: number) => pages[index] ?? []),
});

type Props = Parameters<typeof usePdfFormFields>[0];
const render = (props: Props) =>
  renderHook((now: Props) => usePdfFormFields(now), { initialProps: props });

describe('every page’s fields', () => {
  it('reads every page once, in order, while they are wanted', async () => {
    const engine = engineOf([[named('a')], [], [named('b')]]);
    const { result, rerender } = render({ engine, pages: 3, form: 'fields', wanted: true });
    await waitFor(() => expect(result.current.fields).not.toBeNull());
    expect(result.current.fields!.map((page) => page.map((field) => field.name))).toEqual([
      ['a'],
      [],
      ['b'],
    ]);
    rerender({ engine, pages: 3, form: 'fields', wanted: true });
    expect(engine.fields.mock.calls).toEqual([[0], [1], [2]]);
  });

  it('reads nothing until they are wanted', () => {
    const engine = engineOf([[named('a')]]);
    const { result } = render({ engine, pages: 1, form: 'fields', wanted: false });
    expect(result.current.fields).toBeNull();
    expect(engine.fields).not.toHaveBeenCalled();
  });

  it('answers none for a file with no form, reading nothing', () => {
    const engine = engineOf([[named('a')]]);
    const { result } = render({ engine, pages: 1, form: 'none', wanted: true });
    expect(result.current).toEqual({ fields: [], failed: false });
    expect(engine.fields).not.toHaveBeenCalled();
  });

  it('reads another file’s afresh', async () => {
    const first = engineOf([[named('a')]]);
    const second = engineOf([[named('b')]]);
    const { result, rerender } = render({ engine: first, pages: 1, form: 'fields', wanted: true });
    await waitFor(() => expect(result.current.fields?.[0]?.[0]?.name).toBe('a'));
    rerender({ engine: second, pages: 1, form: 'fields', wanted: true });
    expect(result.current.fields).toBeNull();
    await waitFor(() => expect(result.current.fields?.[0]?.[0]?.name).toBe('b'));
  });

  // building-fields.md "The field tools": a field built is shown by showing the pages anew.
  it('reads again when the pages are shown anew, keeping the last read meanwhile', async () => {
    const pages: (readonly PageField[])[] = [[named('a')]];
    const engine = engineOf(pages);
    const shown = {};
    const { result, rerender } = render({ engine, pages: 1, shown, form: 'fields', wanted: true });
    await waitFor(() => expect(result.current.fields?.[0]?.[0]?.name).toBe('a'));
    pages[0] = [named('a'), named('Text 1')];
    rerender({ engine, pages: 1, shown: {}, form: 'fields', wanted: true });
    expect(result.current.fields?.[0]?.map(({ name }) => name)).toEqual(['a']);
    await waitFor(() => expect(result.current.fields?.[0]).toHaveLength(2));
    expect(engine.fields).toHaveBeenCalledTimes(2);
  });

  it('logs a failure, and says so', async () => {
    const engine = { fields: vi.fn(async () => Promise.reject(new Error('gone'))) };
    const { result } = render({ engine, pages: 2, form: 'fields', wanted: true });
    await waitFor(() =>
      expect(debugLog).toHaveBeenCalledWith('[pdf] form-fields-failed reason=Error: gone'),
    );
    expect(result.current).toEqual({ fields: null, failed: true });
  });
});
