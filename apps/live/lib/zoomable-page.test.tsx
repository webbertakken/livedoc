// @vitest-environment jsdom
// docs/specs/035-pdf-documents/accessibility.md "Seeing", 034-text-documents/editing-surface.md "Zoom": a PDF tab's or
// a text document's page zooms with the browser; the editor's pin comes back as the last such surface goes.
import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { debugLog } from '@/lib/debug-log';
import { useZoomablePage, ZOOMABLE_VIEWPORT } from './zoomable-page';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

const PINNED = 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no';

afterEach(() => {
  document.head.innerHTML = '';
});

describe('useZoomablePage', () => {
  it('drops the pin while a surface is shown, logs it, and puts it back as it goes', () => {
    document.head.innerHTML = `<meta name="viewport" content="${PINNED}">`;
    const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]')!;

    const hook = renderHook(() => useZoomablePage('pdf'));
    expect(meta.content).toBe(ZOOMABLE_VIEWPORT);
    expect(debugLog).toHaveBeenCalledWith('[viewport] zoomable for pdf');

    hook.unmount();
    expect(meta.content).toBe(PINNED);
    expect(debugLog).toHaveBeenCalledWith('[viewport] pinned again after pdf');
  });

  it('keeps the page zoomable until the last of two surfaces shown at once goes', () => {
    document.head.innerHTML = `<meta name="viewport" content="${PINNED}">`;
    const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]')!;

    const pdf = renderHook(() => useZoomablePage('pdf'));
    const text = renderHook(() => useZoomablePage('text-document'));
    pdf.unmount();
    expect(meta.content).toBe(ZOOMABLE_VIEWPORT);
    text.unmount();
    expect(meta.content).toBe(PINNED);
  });

  it('leaves a page with no viewport of its own as it is', () => {
    const hook = renderHook(() => useZoomablePage('pdf'));
    hook.unmount();
    expect(document.head.querySelector('meta')).toBeNull();
  });
});
