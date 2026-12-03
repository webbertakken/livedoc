// @vitest-environment jsdom
// docs/specs/035-pdf-documents/fields.md "A PDF with no fields": the notice shows once per document, in this browser,
// the first time a fill mark's tool is taken on a PDF with no fields; never on one with fields.
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { debugLog } from '@/lib/debug-log';
import { PDF_READING_DOCUMENTS_MAX } from './pdf-reading';
import {
  noFieldsNoticed,
  noteNoFieldsNotice,
  PDF_NO_FIELDS_NOTICED_KEY,
  usePdfNoFieldsNotice,
} from './usePdfNoFieldsNotice';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

beforeEach(() => {
  localStorage.clear();
  vi.mocked(debugLog).mockClear();
});

const notice = (props: { documentId: string; noFields: boolean; filling: boolean }) =>
  renderHook((now) => usePdfNoFieldsNotice(now), { initialProps: props });

describe('the no-fields notice', () => {
  it('shows once a fill mark’s tool is taken on a PDF with no fields, and stays for the open', () => {
    const hook = notice({ documentId: 'doc-1', noFields: true, filling: false });
    expect(hook.result.current).toBe(false);
    hook.rerender({ documentId: 'doc-1', noFields: true, filling: true });
    expect(hook.result.current).toBe(true);
    hook.rerender({ documentId: 'doc-1', noFields: true, filling: false });
    expect(hook.result.current).toBe(true);
    expect(noFieldsNoticed('doc-1')).toBe(true);
    expect(debugLog).toHaveBeenCalledWith('[pdf] no-fields-notice');
  });

  it('shows no more for a document it was shown for, nor on a PDF with fields', () => {
    noteNoFieldsNotice('doc-1');
    expect(notice({ documentId: 'doc-1', noFields: true, filling: true }).result.current).toBe(
      false,
    );
    expect(notice({ documentId: 'doc-2', noFields: false, filling: true }).result.current).toBe(
      false,
    );
    expect(debugLog).not.toHaveBeenCalled();
  });

  it('keeps the latest documents alone, and reads what it cannot parse as none', () => {
    for (let n = 0; n <= PDF_READING_DOCUMENTS_MAX; n += 1) noteNoFieldsNotice(`doc-${n}`);
    expect(noFieldsNoticed('doc-0')).toBe(false);
    expect(noFieldsNoticed(`doc-${PDF_READING_DOCUMENTS_MAX}`)).toBe(true);
    localStorage.setItem(PDF_NO_FIELDS_NOTICED_KEY, '{not json');
    expect(noFieldsNoticed('doc-1')).toBe(false);
    localStorage.setItem(PDF_NO_FIELDS_NOTICED_KEY, '{"a":1}');
    expect(noFieldsNoticed('a')).toBe(false);
  });
});
