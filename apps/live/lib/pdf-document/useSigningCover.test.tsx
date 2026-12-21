// @vitest-environment jsdom
// docs/specs/035-pdf-documents/signing.md "Certificate signatures": What it covers, kept current while the dialog's
// details step is open, and read not at all while it is not.
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PdfChange, PdfLiveChanges } from '@livedoc/pdf-documents';
import { useSigningCover } from './useSigningCover';

describe('useSigningCover', () => {
  it('reads the cover while active, again on every change, and nothing while not', () => {
    const doc = PdfLiveChanges.load();
    const { result, rerender } = renderHook(({ active }) => useSigningCover(doc, 2, active), {
      initialProps: { active: true },
    });
    expect(result.current).toMatchObject({ pages: 2, turns: 0 });
    act(() => void PdfChange.apply(doc, PdfChange.turnPage('p:1', null, 90)!));
    expect(result.current).toMatchObject({ pages: 2, turns: 1 });
    rerender({ active: false });
    expect(result.current).toBeNull();
  });

  it('holds nothing without live changes to read', () => {
    expect(renderHook(() => useSigningCover(null, 2, true)).result.current).toBeNull();
  });
});
