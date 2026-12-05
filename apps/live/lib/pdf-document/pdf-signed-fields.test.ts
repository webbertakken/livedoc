// @vitest-environment jsdom
// docs/specs/035-pdf-documents/signing.md "The page button": the pages' buttons read the signatures once read, and
// open the Signatures panel, focus asked of the row where a signature is the field's.
import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { FileSignature } from '@livedoc/pdf-documents';
import { usePdfSignedFields } from './pdf-signed-fields';

const one = { check: 'intact' } as FileSignature;

describe('what the pages’ signature buttons read', () => {
  it('is none while the signatures are read, or where there are none', () => {
    const focusRow = vi.fn();
    expect(
      renderHook(() => usePdfSignedFields({ read: { phase: 'reading' }, focusRow }, vi.fn())).result
        .current,
    ).toBeNull();
    expect(
      renderHook(() =>
        usePdfSignedFields({ read: { phase: 'ready', signatures: [] }, focusRow }, vi.fn()),
      ).result.current,
    ).toBeNull();
  });

  it('opens the panel, asking the row to take focus where a signature is the field’s', () => {
    const focusRow = vi.fn();
    const reveal = vi.fn();
    const read = { phase: 'ready' as const, signatures: [one] };
    const { result } = renderHook(() => usePdfSignedFields({ read, focusRow }, reveal));
    expect(result.current?.signatures).toEqual([one]);
    result.current?.open(0);
    expect(focusRow).toHaveBeenCalledWith(0);
    result.current?.open(null);
    expect(focusRow).toHaveBeenCalledTimes(1);
    expect(reveal).toHaveBeenCalledTimes(2);
  });
});
