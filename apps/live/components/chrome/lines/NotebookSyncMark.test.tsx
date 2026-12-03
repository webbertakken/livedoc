// @vitest-environment jsdom

// docs/specs/020-import-export/remarkable-import.md "Notebook origin" (R7, R26, R27): a document made from a notebook
// says so beside its name, "From reMarkable, last synced <date>", the date the origin's `syncedAt`.

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { NotebookSyncMark, notebookSyncLine } from './NotebookSyncMark';

afterEach(cleanup);

const SYNCED = Date.UTC(2026, 11, 3, 12);

describe('notebookSyncLine', () => {
  it('reads the day, month and year of the last sync', () => {
    expect(notebookSyncLine(SYNCED)).toBe('Last synced 3 Dec 2026');
  });
});

describe('NotebookSyncMark', () => {
  it('names the whole line for assistive technology', () => {
    render(<NotebookSyncMark syncedAt={SYNCED} />);
    expect(
      screen.getByRole('img', { name: 'From reMarkable, last synced 3 Dec 2026' }),
    ).toBeTruthy();
  });

  it('shows the line in a hover card', () => {
    render(<NotebookSyncMark syncedAt={SYNCED} />);
    const mark = screen.getByRole('img');
    fireEvent.pointerEnter(mark, { pointerType: 'mouse' });
    fireEvent.pointerMove(mark, { pointerType: 'mouse' });
    const [title, description] = [...screen.getByRole('tooltip').querySelectorAll('p')];
    expect(title?.textContent).toBe('From reMarkable');
    expect(description?.textContent).toBe('Last synced 3 Dec 2026.');
  });

  it('is reached by the keyboard', () => {
    render(<NotebookSyncMark syncedAt={SYNCED} />);
    expect(screen.getByRole('img').tabIndex).toBe(0);
  });
});
