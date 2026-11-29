// @vitest-environment jsdom
// docs/specs/029-sheets/plan-links.md "Form responses": a sheet starter's spreadsheet is made for a document in the
// cloud, never for one kept only in This Browser; a failure is said, and answered as none.
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useStarterSpreadsheet } from './useStarterSpreadsheet';
import { SPREADSHEET_MAKE_FAILED as MAKE_FAILED } from '@/lib/spreadsheet/spreadsheet-made';

const offline = vi.hoisted(() => ({ value: false }));
vi.mock('@/hooks/persistence/useIsOfflineDocument', () => ({
  useIsOfflineDocument: () => offline.value,
}));

function setup(make: ReturnType<typeof vi.fn>, documentId: string | null = 'doc') {
  const toast = vi.fn();
  const { result } = renderHook(() =>
    useStarterSpreadsheet({
      ownerId: 'me',
      documentId,
      place: { folderId: 'f1' },
      toast,
      make: make as never,
    }),
  );
  return { run: result.current, toast };
}

describe('useStarterSpreadsheet', () => {
  it('makes and connects the spreadsheet for the Form tab, in the place asked for', async () => {
    const make = vi.fn(async () => ({ documentId: 'book', sheetId: 's' }));
    const { run } = setup(make);
    let out: unknown;
    await act(async () => {
      out = await run!('Feedback', 'tab');
    });
    expect(out).toEqual({ documentId: 'book', sheetId: 's' });
    expect(make).toHaveBeenCalledWith('me', {
      heading: 'Feedback',
      form: { documentId: 'doc', tabId: 'tab' },
      place: { folderId: 'f1' },
    });
  });

  it('says a failure and answers none', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { run, toast } = setup(vi.fn(async () => Promise.reject(new Error('403'))));
    let out: unknown;
    await act(async () => {
      out = await run!('Feedback', 'tab');
    });
    expect(out).toBeNull();
    expect(toast).toHaveBeenCalledWith(MAKE_FAILED);
  });

  it('offers none for a document kept only in This Browser, or none yet', () => {
    offline.value = true;
    expect(setup(vi.fn()).run).toBeUndefined();
    offline.value = false;
    expect(setup(vi.fn(), null).run).toBeUndefined();
  });
});
