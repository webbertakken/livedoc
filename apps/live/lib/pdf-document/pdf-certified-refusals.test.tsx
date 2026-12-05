// @vitest-environment jsdom
// docs/specs/035-pdf-documents/signing.md "Certified files": the page holds the file's certification on its live
// changes once its signatures are read, says the reason once a refusal, and logs it; a locked mark's refusal is said by
// the same hook.
import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  FileSignature,
  Mark,
  PageName,
  PdfCertifiedChanges,
  PdfLiveChanges,
  type FileSignature as Signature,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { PDF_CERTIFIED_COPY, usePdfChangeRefusals } from './pdf-certified-refusals';
import { MARK_LOCKED_COPY, PdfLockedRefusals } from './pdf-locked-refusals';
import type { PdfSignaturesRead } from './usePdfSignatures';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

const certifying = (permission: number): Signature =>
  FileSignature.of(
    {
      encoding: 'ETSI.CAdES.detached',
      time: '',
      reason: '',
      byteRange: [0, 10, 20, 30],
      permission,
    },
    50,
    null,
    'intact',
  );
const ready = (signatures: readonly Signature[]) => ({ phase: 'ready' as const, signatures });
const highlight = Mark.highlight({
  id: 'm1',
  page: PageName.ofObject(3),
  quads: [[72, 720, 172, 720, 72, 700, 172, 700]],
  text: 'The quick',
  colour: '#fdf1a9',
  opacity: 1,
  author: 'Ada',
  createdAt: 1,
})!;

describe('usePdfChangeRefusals', () => {
  it('holds the certification and says why a mark was refused', () => {
    const doc = PdfLiveChanges.load();
    const onProblem = vi.fn();
    renderHook(() => usePdfChangeRefusals(doc, ready([certifying(2)]), onProblem));
    expect(PdfCertifiedChanges.held(doc)).toBe('fields');
    expect(PdfCertifiedChanges.certifiable(doc)).toBe(false);
    expect(PdfLiveChanges.addMark(doc, highlight)).toBe('pdf_certified');
    expect(onProblem).toHaveBeenCalledWith(PDF_CERTIFIED_COPY.fields);
    expect(PDF_CERTIFIED_COPY.fields).toBe(
      'The person who certified this PDF doesn’t allow marks.',
    );
    expect(debugLog).toHaveBeenCalledWith(
      '[pdf] change-refused reason=pdf_certified allows=fields',
    );
  });

  it('lets every change through where nothing certifies, and once the file is no longer certified', () => {
    const doc = PdfLiveChanges.load();
    const hook = renderHook(
      ({ signatures }) => usePdfChangeRefusals(doc, ready(signatures), vi.fn()),
      {
        initialProps: { signatures: [certifying(1)] },
      },
    );
    expect(PdfCertifiedChanges.held(doc)).toBe('no-changes');
    hook.rerender({ signatures: [certifying(0)] });
    expect(PdfCertifiedChanges.held(doc)).toBeNull();
    expect(PdfLiveChanges.addMark(doc, highlight)).toBeNull();
  });

  it('says a locked mark’s refusal, and stops listening once gone', () => {
    const doc = PdfLiveChanges.load();
    const onProblem = vi.fn();
    const hook = renderHook(() => usePdfChangeRefusals(doc, ready([certifying(2)]), onProblem));
    PdfLockedRefusals.refused(doc);
    expect(onProblem).toHaveBeenCalledWith(MARK_LOCKED_COPY);
    hook.unmount();
    onProblem.mockClear();
    PdfCertifiedChanges.refused(doc);
    expect(onProblem).not.toHaveBeenCalled();
  });

  it('says a file may be certified once its signatures are read and none is there', () => {
    const doc = PdfLiveChanges.load();
    const hook = renderHook(({ read }) => usePdfChangeRefusals(doc, read, vi.fn()), {
      initialProps: { read: { phase: 'reading' } as PdfSignaturesRead },
    });
    expect(PdfCertifiedChanges.certifiable(doc)).toBe(false);
    hook.rerender({ read: ready([]) });
    expect(PdfCertifiedChanges.certifiable(doc)).toBe(true);
  });

  it('holds nothing without live changes', () => {
    expect(() =>
      renderHook(() => usePdfChangeRefusals(null, { phase: 'reading' }, vi.fn())),
    ).not.toThrow();
  });
});
