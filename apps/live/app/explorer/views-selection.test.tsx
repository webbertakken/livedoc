// @vitest-environment jsdom

// docs/specs/013-workspace/explorer-selection.md "The model": every view draws the selection the same way: each
// selected document's row or card names its document and is marked selected, with a tint and a 2 px ring.
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CardView } from './CardView';
import { DetailsView } from './details/DetailsView';
import { paneDocument, viewProps } from './explorer-view.fixture';
import { ENTRY_ATTRIBUTE } from './useExplorerSelection';
import { ListView } from './views';

beforeEach(() => {
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const docs = [paneDocument('a'), paneDocument('b')];
const props = { ...viewProps(docs), isSelected: (id: string) => id === 'b' };

describe.each([
  ['List', ListView, /outline-brand-600/],
  ['Card', CardView, /ring-brand-600/],
  ['Details', DetailsView, /outline-brand-600/],
] as const)('the %s view', (_name, View, ring) => {
  it('marks the selected document, and only it', () => {
    const { container } = render(<View {...props} />);
    const a = container.querySelector(`[${ENTRY_ATTRIBUTE}="a"]`)!;
    const b = container.querySelector(`[${ENTRY_ATTRIBUTE}="b"]`)!;
    expect(b.getAttribute('data-selected')).toBe('true');
    expect(b.className).toMatch(ring);
    expect(a.hasAttribute('data-selected')).toBe(false);
    expect(a.className).not.toMatch(ring);
  });

  it('marks none without a selection', () => {
    const { container } = render(<View {...viewProps(docs)} />);
    expect(container.querySelector('[data-selected]')).toBeNull();
  });
});
