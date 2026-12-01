// @vitest-environment jsdom
import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Element, StickyElement } from '@livedoc/document';
import { serialiseElements } from '@/lib/clipboard-payload';
import { useClipboard } from './useClipboard';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn(), titleCaseType: (s: string) => s }));

// docs/specs/006-document/kinds-outside-the-canvas.md "The editor's state": the canvas's paste listens only while a
// canvas tab shows. On a surface tab a paste is never the canvas's: unclaimed, and nothing lands.

const copied: StickyElement = {
  id: 'copied',
  type: 'sticky',
  x: 0,
  y: 0,
  width: 200,
  height: 200,
  label: 'Order placed',
};

function harness(listening: boolean) {
  let elements: Element[] = [copied];
  const hook = renderHook(
    ({ listening: on }) =>
      useClipboard({
        listening: on,
        isReadOnly: false,
        embedMode: false,
        readSelection: () => ({ selectedId: 'copied', multiSelectedIds: new Set<string>() }),
        editingId: null,
        setEditingId: () => {},
        activeTab: { id: 't', name: 'Board', elements },
        commit: (m) => {
          elements = m(elements);
        },
        setSelectedId: () => {},
        setMultiSelectedIds: () => {},
        ownerId: 'me',
        documentId: 'd',
        toast: { error: vi.fn(), info: vi.fn() } as never,
      }),
    { initialProps: { listening } },
  );
  return { hook, elements: () => elements };
}

function paste(text: string): boolean {
  const event = new Event('paste', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', {
    value: { getData: () => text, files: [], items: [] },
  });
  document.body.dispatchEvent(event);
  return event.defaultPrevented;
}

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
});

describe('the canvas’s paste on a surface tab', () => {
  it('leaves a paste unclaimed and lands nothing while no canvas tab shows', () => {
    const h = harness(false);
    expect(paste(serialiseElements([copied]))).toBe(false);
    expect(h.elements()).toHaveLength(1);
  });

  it('pastes again once a canvas tab shows', () => {
    const h = harness(false);
    h.hook.rerender({ listening: true });
    expect(paste(serialiseElements([copied]))).toBe(true);
    expect(h.elements()).toHaveLength(2);
  });
});
