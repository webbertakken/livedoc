// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useOfficeAbusePlace } from './useOfficeAbusePlace';

// docs/specs/016-platform/abuse-reports.md "Where": a spreadsheet's and a PDF's place is its document and tab, read
// when the form opens; a document in This Browser has none.

const scope = { documentId: 'doc_1', tabId: 'tab-1', shareCode: null };

describe('useOfficeAbusePlace', () => {
  it('names the document and its tab as named when the form opens, the same while they are', () => {
    let name = 'Budget';
    const hook = renderHook(({ at }) => useOfficeAbusePlace(at, () => name), {
      initialProps: { at: scope },
    });
    const first = hook.result.current!;
    name = 'Budget 2027';
    hook.rerender({ at: { ...scope } });
    expect(hook.result.current).toBe(first);
    expect(first()).toEqual({
      documentId: 'doc_1',
      link: window.location.href,
      shareCode: null,
      tab: { id: 'tab-1', name: 'Budget 2027' },
      selection: null,
    });
  });

  it('has none for a document in This Browser', () => {
    expect(renderHook(() => useOfficeAbusePlace(null, () => 'Budget')).result.current).toBeNull();
  });
});
