// @vitest-environment jsdom

// Folders in the Explorer card grid are tiles (docs/specs/013-workspace/folder-tiles.md): a compact bar with the folder
// glyph and name, four to a document card's height, one button that opens it, a drop target, and the first document
// on a new row.

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CardView } from './CardView';
import { paneDocument, projectsFolder, viewProps } from './explorer-view.fixture';

// A drag resting over the folder, as the Explorer's drop target reports it while one is over.
const over = vi.hoisted(() => ({ now: false }));
vi.mock('./useExplorerDropTarget', () => ({
  useExplorerDropTarget: () => ({ isDragOver: over.now, handlers: {} }),
}));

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

const has = (className: string, token: string) => className.split(/\s+/).includes(token);
const tile = () => screen.getByRole('button', { name: 'Open folder Projects' }).parentElement!;

describe('a folder in the card grid', () => {
  it('is a compact tile: the folder glyph and its name in one bar, with no preview', () => {
    render(<CardView {...viewProps([paneDocument('Plan')], [projectsFolder])} />);
    const open = screen.getByRole('button', { name: 'Open folder Projects' });
    expect(open.querySelector('svg')).not.toBeNull();
    expect(within(open).getByText('Projects')).toBeTruthy();
    expect(within(open).getByText('3')).toBeTruthy();
    expect(has(tile().className, 'h-13')).toBe(true);
    expect(tile().querySelector('.h-48')).toBeNull();
    expect(screen.getAllByRole('button', { name: /^Open folder/ })).toHaveLength(1);
  });

  it('opens from anywhere on the tile but its menu', () => {
    const props = viewProps([], [projectsFolder]);
    render(<CardView {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open folder Projects' }));
    expect(props.onOpenFolder).toHaveBeenCalledWith('f1');
    const menu = screen.getByRole('button', { name: 'Menu for folder Projects' });
    expect(screen.getByRole('button', { name: 'Open folder Projects' }).contains(menu)).toBe(false);
  });

  it('rings the whole tile while a drag rests over it', () => {
    over.now = true;
    render(<CardView {...viewProps([], [projectsFolder])} />);
    expect(has(tile().className, 'ring-2')).toBe(true);
    over.now = false;
  });

  it('renames in place', () => {
    const props = viewProps([], [projectsFolder]);
    render(<CardView {...props} renamingFolderId="f1" />);
    const field = screen.getByRole('textbox', { name: 'Rename Projects' });
    expect(screen.queryByRole('button', { name: 'Open folder Projects' })).toBeNull();
    fireEvent.change(field, { target: { value: 'Plans' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(props.onCommitRenameFolder).toHaveBeenCalledWith('f1', 'Plans');
  });

  it('shows no count for an empty folder, and opens its menu', () => {
    const props = {
      ...viewProps([], [projectsFolder]),
      childrenCount: () => 0,
      documentsCount: () => 0,
    };
    render(<CardView {...props} />);
    const open = screen.getByRole('button', { name: 'Open folder Projects' });
    expect(open.textContent).toBe('Projects');
    fireEvent.click(screen.getByRole('button', { name: 'Menu for folder Projects' }));
    expect(screen.getByRole('menu')).toBeTruthy();
  });

  it('starts the first document on a new row, below the folders', () => {
    const { container, unmount } = render(
      <CardView {...viewProps([paneDocument('Plan'), paneDocument('Map')], [projectsFolder])} />,
    );
    const cards = container.querySelectorAll('[data-explorer-document]');
    expect(has(cards[0]!.className, 'col-start-1')).toBe(true);
    expect(has(cards[1]!.className, 'col-start-1')).toBe(false);
    unmount();
    const alone = render(<CardView {...viewProps([paneDocument('Plan')])} />);
    expect(
      has(alone.container.querySelector('[data-explorer-document]')!.className, 'col-start-1'),
    ).toBe(false);
  });
});
