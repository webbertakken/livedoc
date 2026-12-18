// @vitest-environment jsdom
// docs/specs/035-pdf-documents/objects.md "Named places": the Outline panel's two tabs, Bookmarks first.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PageName, type PageInfo } from '@livedoc/pdf-documents';
import { OUTLINE_COPY } from './PdfBookmarksList';
import { PdfOutlinePanel } from './PdfOutlinePanel';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

const PAGES: PageInfo[] = [
  { name: PageName.ofObject(1), width: 612, height: 792, rotation: 0, label: null },
];

describe('the Outline panel', () => {
  it('shows Bookmarks first, then Places, and goes to a place pressed', async () => {
    const onFollow = vi.fn();
    render(
      <PdfOutlinePanel
        engine={{ outline: async () => ({ items: [], cut: false }) }}
        pages={PAGES}
        page={0}
        places={{
          phase: 'ready',
          listed: [{ id: 'f:intro', name: 'Intro', page: PAGES[0]!.name, at: [5, 6] }],
          cut: false,
        }}
        placeEditing={null}
        onFollow={onFollow}
      />,
    );
    await act(async () => {});
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((tab) => [tab.textContent, tab.getAttribute('aria-selected')])).toEqual([
      ['Bookmarks', 'true'],
      ['Places', 'false'],
    ]);
    expect(screen.getByText(OUTLINE_COPY.none)).toBeTruthy();
    fireEvent.click(tabs[1]!);
    fireEvent.click(screen.getByRole('option'));
    expect(onFollow).toHaveBeenCalledWith({
      kind: 'place',
      page: PAGES[0]!.name,
      x: 5,
      y: 6,
      place: 'f:intro',
    });
  });
});
