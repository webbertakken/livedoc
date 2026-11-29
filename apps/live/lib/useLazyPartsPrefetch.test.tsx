// @vitest-environment jsdom
// docs/specs/034-text-documents/performance.md "Loaded on first use": once the surface is ready its parts are fetched
// while idle; a pointer over, or focus in, the menu bar or the toolbar fetches every one still missing at once.
import { render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { prefetchParts, prefetchPartsWhenIdle } from './lazy-part-registry';
import { useLazyPartsPrefetch } from './useLazyPartsPrefetch';

vi.mock('./lazy-part-registry', () => ({
  prefetchParts: vi.fn(() => Promise.resolve()),
  prefetchPartsWhenIdle: vi.fn(() => stop),
}));
const stop = vi.fn();

afterEach(() => vi.clearAllMocks());

function Surface({ ready }: { ready: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  useLazyPartsPrefetch(ready, root);
  return (
    <div ref={root}>
      <div role="menubar">
        <button type="button">File</button>
      </div>
      <div role="toolbar">
        <button type="button">Bold</button>
      </div>
      <p>Writing</p>
    </div>
  );
}

describe('useLazyPartsPrefetch', () => {
  it('fetches while idle once ready, and stops when the surface goes', () => {
    const { rerender, unmount } = render(<Surface ready={false} />);
    expect(prefetchPartsWhenIdle).not.toHaveBeenCalled();
    rerender(<Surface ready />);
    expect(prefetchPartsWhenIdle).toHaveBeenCalledTimes(1);
    unmount();
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it('fetches everything at once on a pointer over the menu bar, or focus in the toolbar, once', () => {
    const { getByText } = render(<Surface ready={false} />);
    getByText('Writing').dispatchEvent(new Event('pointerover', { bubbles: true }));
    expect(prefetchParts).not.toHaveBeenCalled();
    getByText('File').dispatchEvent(new Event('pointerover', { bubbles: true }));
    expect(prefetchParts).toHaveBeenCalledTimes(1);
    getByText('Bold').dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(prefetchParts).toHaveBeenCalledTimes(1);
  });

  it('fetches at once on focus in the toolbar', () => {
    const { getByText } = render(<Surface ready={false} />);
    getByText('Bold').dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(prefetchParts).toHaveBeenCalledTimes(1);
  });
});
