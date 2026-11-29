// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { showSelectionDragImage } from './selection-drag-image';

// docs/specs/013-workspace/explorer-selection.md "Acting on the selection": a dragged selection shows its count.
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('showSelectionDragImage', () => {
  it('shows the count as the drag image, then takes it away once the drag has its picture', () => {
    const setDragImage = vi.fn();
    showSelectionDragImage({ setDragImage } as unknown as DataTransfer, 3);
    const pill = setDragImage.mock.calls[0]![0] as HTMLElement;
    expect(pill.textContent).toBe('3 documents');
    expect(pill.isConnected).toBe(true);
    vi.runAllTimers();
    expect(pill.isConnected).toBe(false);
  });

  it('leaves the picture to the browser where it cannot be set', () => {
    showSelectionDragImage({} as DataTransfer, 2);
    expect(document.body.childElementCount).toBe(0);
  });
});
