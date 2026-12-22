// @vitest-environment jsdom
// docs/specs/035-pdf-documents/accessibility.md "Keyboard": Tab from a mark's or a link's control, or from the pages,
// goes to the next stop in reading order, then the page's fields; past the last it leaves the pages; ⇧Tab before the
// first returns to them; a field's Tab is its own. Logged `[pdf] tab-moved to=<...>`.
import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { debugLog } from '@/lib/debug-log';
import { usePdfTabOrder } from './usePdfTabOrder';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

const rect = (left: number, top: number, height = 20) =>
  ({ left, top, height, width: 20, right: left + 20, bottom: top + height }) as DOMRect;

function control(parent: HTMLElement, data: string, value: string, box: DOMRect) {
  const button = document.createElement(data === 'data-pdf-field' ? 'input' : 'button');
  button.setAttribute(data, value);
  button.getBoundingClientRect = () => box;
  parent.append(button);
  return button;
}

function pagesWith() {
  const before = document.createElement('button');
  const element = document.createElement('div');
  element.tabIndex = 0;
  element.getBoundingClientRect = () => rect(0, 0, 800);
  const after = document.createElement('button');
  document.body.append(before, element, after);
  const page = document.createElement('div');
  page.dataset.pdfPage = '1';
  page.getBoundingClientRect = () => rect(0, -100, 900);
  element.append(page);
  // Drawn out of reading order: the link on the first line, a mark below it, another mark left of the link.
  const below = control(page, 'data-pdf-mark-control', 'm2', rect(10, 300));
  const link = control(page, 'data-pdf-link', '1', rect(300, 100));
  const left = control(page, 'data-pdf-mark-control', 'm1', rect(20, 102));
  const field2 = control(page, 'data-pdf-field', 'b', rect(10, 10));
  field2.dataset.pdfFieldAt = '2';
  const field1 = control(page, 'data-pdf-field', 'a', rect(10, 500));
  field1.dataset.pdfFieldAt = '1';
  const fixed = control(page, 'data-pdf-field', 'c', rect(10, 600));
  fixed.tabIndex = -1;
  renderHook(() => usePdfTabOrder(element));
  return { element, before, after, left, link, below, field1, field2 };
}

const tab = (target: HTMLElement, shiftKey = false) => {
  const event = new KeyboardEvent('keydown', {
    key: 'Tab',
    shiftKey,
    bubbles: true,
    cancelable: true,
  });
  target.dispatchEvent(event);
  return event;
};

afterEach(() => {
  document.body.replaceChildren();
  vi.mocked(debugLog).mockClear();
});

describe('usePdfTabOrder', () => {
  it('walks the marks and links in reading order, then the fields in their order, then leaves', () => {
    const { element, left, link, below, field1, field2 } = pagesWith();
    expect(tab(element).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(left);
    tab(left);
    expect(document.activeElement).toBe(link);
    tab(link);
    expect(document.activeElement).toBe(below);
    tab(below);
    expect(document.activeElement).toBe(field1);
    expect(debugLog).toHaveBeenLastCalledWith('[pdf] tab-moved to=field');
    // A field's Tab is its own.
    expect(tab(field2).defaultPrevented).toBe(false);
    expect(debugLog).toHaveBeenCalledWith('[pdf] tab-moved to=mark');
    expect(debugLog).toHaveBeenCalledWith('[pdf] tab-moved to=link');
  });

  it('goes back the same way, and to the pages before the first', () => {
    const { element, left, link } = pagesWith();
    tab(link, true);
    expect(document.activeElement).toBe(left);
    tab(left, true);
    expect(document.activeElement).toBe(element);
    expect(debugLog).toHaveBeenLastCalledWith('[pdf] tab-moved to=pages');
    // ⇧Tab from the pages is the browser's.
    expect(tab(element, true).defaultPrevented).toBe(false);
  });

  it('leaves the pages after their last stop', () => {
    const { after, below, field1, field2 } = pagesWith();
    field1.remove();
    field2.remove();
    tab(below);
    expect(document.activeElement).toBe(after);
    expect(debugLog).toHaveBeenLastCalledWith('[pdf] tab-moved to=out');
  });

  it('hears no Tab with ⌘, ⌃ or ⌥, nor from elsewhere', () => {
    const { left } = pagesWith();
    const event = new KeyboardEvent('keydown', {
      key: 'Tab',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    left.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    const other = document.createElement('span');
    left.parentElement!.append(other);
    expect(tab(other).defaultPrevented).toBe(false);
  });
});
