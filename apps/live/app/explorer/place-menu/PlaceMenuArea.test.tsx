// @vitest-environment jsdom

// The place's own menu (docs/specs/013-workspace/folders.md "The place's own menu").

import { cleanup, createEvent, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Portal } from '@livedoc/ui';
import { track } from '@/lib/telemetry';
import { PlaceMenuArea } from './PlaceMenuArea';
import { COLUMN_HEADERS_ATTRIBUTE } from './place-menu-spot';
import type { NewFolderHere } from './useNewFolderHere';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

const create = vi.fn();
const newFolder: NewFolderHere = {
  place: { id: 'f1', name: 'Orders' },
  label: 'New Subfolder',
  create,
};

const draw = (offer: NewFolderHere | null = newFolder) =>
  render(
    <PlaceMenuArea newFolder={offer}>
      <div data-testid="page">
        <header data-testid="bar">LiveDoc</header>
        <main>
          <h1>Orders heading</h1>
          <div {...{ [COLUMN_HEADERS_ATTRIBUTE]: '' }}>
            <button type="button">Name</button>
          </div>
          <ul>
            <li data-testid="row" onContextMenu={(e) => e.preventDefault()}>
              Row with a menu
            </li>
            <li>Row being renamed</li>
          </ul>
          <a href="/document/1">A link</a>
          <button type="button">A button</button>
          <input aria-label="A field" />
          <img alt="A picture" />
          <p>Some words</p>
          <aside>The preview</aside>
          <div data-testid="empty" />
          <Portal>
            <p>A dialog</p>
          </Portal>
        </main>
      </div>
    </PlaceMenuArea>,
  );

/** Right-clicks and answers whether the browser's own menu was kept from opening. */
const rightClick = (target: Element): boolean => {
  const event = createEvent.contextMenu(target);
  fireEvent(target, event);
  return event.defaultPrevented;
};
const menu = () => screen.queryByRole('menu', { name: 'Orders' });

beforeEach(() => vi.clearAllMocks());
afterEach(() => {
  document.getSelection()?.removeAllRanges();
  cleanup();
});

describe('PlaceMenuArea', () => {
  it.each([
    ['empty space in the pane', () => screen.getByTestId('empty')],
    ['the page behind the pane', () => screen.getByTestId('page')],
    ['the title row', () => screen.getByText('Orders heading')],
    ['a column header', () => screen.getByRole('button', { name: 'Name' })],
  ])('opens on %s', (_, target) => {
    draw();
    expect(rightClick(target())).toBe(true);
    expect(menu()).not.toBeNull();
  });

  it.each([
    ['a row being renamed', () => screen.getByText('Row being renamed')],
    ['a link', () => screen.getByRole('link')],
    ['a button', () => screen.getByRole('button', { name: 'A button' })],
    ['a field', () => screen.getByRole('textbox')],
    ['a picture', () => screen.getByRole('img')],
    ['the preview', () => screen.getByText('The preview')],
    ['a bar', () => screen.getByTestId('bar')],
    ['a dialog drawn from inside it', () => screen.getByText('A dialog')],
  ])('leaves %s its own menu', (_, target) => {
    draw();
    expect(rightClick(target())).toBe(false);
    expect(menu()).toBeNull();
  });

  it('stays out of the way of a row that opened its own menu', () => {
    draw();
    rightClick(screen.getByTestId('row'));
    expect(menu()).toBeNull();
  });

  it('leaves selected text its own menu', () => {
    draw();
    document.getSelection()!.selectAllChildren(screen.getByText('Some words'));
    expect(rightClick(screen.getByText('Some words'))).toBe(false);
    expect(rightClick(screen.getByText('Orders heading'))).toBe(true);
  });

  it('makes the folder, says so once, and closes', () => {
    draw();
    rightClick(screen.getByTestId('empty'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'New Subfolder' }));
    expect(create).toHaveBeenCalledTimes(1);
    expect(vi.mocked(track).mock.calls).toEqual([['Explorer', 'Used', 'PlaceMenuNewFolder']]);
    expect(menu()).toBeNull();
  });

  it('offers nothing where no folder can be made', () => {
    draw(null);
    expect(rightClick(screen.getByTestId('empty'))).toBe(false);
    expect(rightClick(screen.getByRole('button', { name: 'Name' }))).toBe(false);
    expect(screen.queryByRole('menu')).toBeNull();
  });
});
