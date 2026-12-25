// @vitest-environment jsdom

// docs/specs/013-workspace/explorer-selection.md "Selecting": an entry's check box, a click on its selection area,
// modifier clicks on its name, Space on its name, and Shift+arrows to the next document.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  entrySelectionHandlers,
  entryToward,
  SelectionCheckbox,
  type EntrySelection,
} from './entry-selection';
import { ENTRY_ATTRIBUTE, PANE_ATTRIBUTE } from './useExplorerSelection';

afterEach(cleanup);

const selectionOf = (over: Partial<EntrySelection> = {}): EntrySelection => ({
  selected: false,
  anySelected: false,
  only: vi.fn(),
  toggle: vi.fn(),
  range: vi.fn(),
  rangeTo: vi.fn(),
  together: [],
  ...over,
});

function Entry({ id, selection }: { id: string; selection?: EntrySelection }) {
  return (
    <li
      {...{ [ENTRY_ATTRIBUTE]: id }}
      {...entrySelectionHandlers(selection)}
      data-testid={`row-${id}`}
    >
      <SelectionCheckbox name={`Doc ${id}`} selection={selection} />
      {/* Its picture, a link for the pointer alone, stands before its name, as on a card. */}
      <a href={`/document/${id}`} aria-hidden="true" tabIndex={-1} />
      <a href={`/document/${id}`}>Doc {id}</a>
      <button type="button">Menu {id}</button>
      <span data-testid={`area-${id}`}>area</span>
    </li>
  );
}

const list = (selection: EntrySelection, ids = ['a', 'b', 'c']) =>
  render(
    <ul {...{ [PANE_ATTRIBUTE]: '' }}>
      {ids.map((id) => (
        <Entry key={id} id={id} selection={selection} />
      ))}
    </ul>,
  );

describe('the check box', () => {
  it('is named for its document, says whether it is selected, and toggles', () => {
    const selection = selectionOf({ selected: true });
    render(<SelectionCheckbox name="Plan" selection={selection} />);
    const box = screen.getByRole<HTMLInputElement>('checkbox', { name: 'Select Plan' });
    expect(box.checked).toBe(true);
    fireEvent.click(box);
    expect(selection.toggle).toHaveBeenCalledWith('Pointer');
    fireEvent.click(box, { shiftKey: true });
    expect(selection.range).toHaveBeenCalledWith('Pointer');
  });

  it('shows on hover, focus and touch until anything is selected, then always', () => {
    const { rerender } = render(<SelectionCheckbox name="Plan" selection={selectionOf()} />);
    const target = () => screen.getByRole('checkbox').parentElement!;
    expect(target().className).toMatch(/opacity-0/);
    expect(target().className).toMatch(/pointer-coarse:opacity-100/);
    expect(target().className).toMatch(/pointer-coarse:size-11/);
    rerender(<SelectionCheckbox name="Plan" selection={selectionOf({ anySelected: true })} />);
    expect(target().className).not.toMatch(/opacity-0/);
  });

  it('is absent where the view takes no selection', () => {
    const { container } = render(<SelectionCheckbox name="Plan" selection={undefined} />);
    expect(container.innerHTML).toBe('');
  });
});

describe('a click on an entry', () => {
  it('selects it alone on its selection area, toggles with Ctrl/Cmd, and extends with Shift', () => {
    const selection = selectionOf();
    list(selection);
    fireEvent.click(screen.getByTestId('area-a'));
    expect(selection.only).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('area-a'), { ctrlKey: true });
    fireEvent.click(screen.getByTestId('area-a'), { metaKey: true });
    expect(selection.toggle).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByTestId('area-a'), { shiftKey: true });
    expect(selection.range).toHaveBeenCalledWith('Pointer');
  });

  it('leaves its name opening the document, and its controls their own, unless a modifier selects', () => {
    const selection = selectionOf();
    list(selection);
    const link = screen.getByRole('link', { name: 'Doc a' });
    expect(fireEvent.click(link)).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Menu a' }), { ctrlKey: true });
    expect(selection.only).not.toHaveBeenCalled();
    expect(selection.toggle).not.toHaveBeenCalled();
    // A modifier on the name selects and opens nothing.
    expect(fireEvent.click(link, { ctrlKey: true })).toBe(false);
    expect(selection.toggle).toHaveBeenCalledTimes(1);
    expect(fireEvent.click(link, { shiftKey: true })).toBe(false);
    expect(selection.range).toHaveBeenCalledTimes(1);
  });

  it('does nothing where the view takes no selection', () => {
    render(<Entry id="a" />);
    expect(fireEvent.click(screen.getByTestId('area-a'))).toBe(true);
  });
});

describe('keys on an entry', () => {
  it('toggles it on Space on its name, and leaves Space on other controls alone', () => {
    const selection = selectionOf();
    list(selection);
    expect(fireEvent.keyDown(screen.getByRole('link', { name: 'Doc a' }), { key: ' ' })).toBe(
      false,
    );
    expect(selection.toggle).toHaveBeenCalledWith('Keyboard');
    expect(fireEvent.keyDown(screen.getByRole('button', { name: 'Menu a' }), { key: ' ' })).toBe(
      true,
    );
    expect(
      fireEvent.keyDown(screen.getByRole('link', { name: 'Doc a' }), { key: 'ArrowDown' }),
    ).toBe(true);
    expect(selection.toggle).toHaveBeenCalledTimes(1);
  });

  it('moves focus to the next document on Shift+arrows, extending the range to it', () => {
    const selection = selectionOf();
    list(selection);
    // Rows stacked one under another, as a list lays them out.
    ['a', 'b', 'c'].forEach((id, i) => {
      screen.getByTestId(`row-${id}`).getBoundingClientRect = () =>
        ({ top: i * 30, left: 0, width: 10, height: 30 }) as DOMRect;
    });
    fireEvent.keyDown(screen.getByRole('link', { name: 'Doc a' }), {
      key: 'ArrowDown',
      shiftKey: true,
    });
    expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Doc b' }));
    expect(selection.rangeTo).toHaveBeenCalledWith('b', 'Keyboard');
    fireEvent.keyDown(screen.getByRole('link', { name: 'Doc b' }), {
      key: 'ArrowUp',
      shiftKey: true,
    });
    expect(selection.rangeTo).toHaveBeenLastCalledWith('a', 'Keyboard');
    // Past the ends there is nowhere to go.
    expect(
      fireEvent.keyDown(screen.getByRole('link', { name: 'Doc a' }), {
        key: 'ArrowUp',
        shiftKey: true,
      }),
    ).toBe(true);
    expect(selection.rangeTo).toHaveBeenCalledTimes(2);
  });
});

describe('entryToward', () => {
  // jsdom lays nothing out: each entry is given its box.
  const placed = (boxes: Record<string, { top: number; left: number }>) => {
    const pane = document.createElement('div');
    pane.setAttribute(PANE_ATTRIBUTE, '');
    for (const [id, box] of Object.entries(boxes)) {
      const el = document.createElement('div');
      el.setAttribute(ENTRY_ATTRIBUTE, id);
      el.getBoundingClientRect = () => ({ ...box, width: 10, height: 10 }) as DOMRect;
      pane.append(el);
    }
    document.body.append(pane);
    const at = (id: string) => pane.querySelector(`[${ENTRY_ATTRIBUTE}="${id}"]`)!;
    return { pane, at };
  };

  it('steps through a grid of cards by column for Up and Down, and in order for Left and Right', () => {
    const { pane, at } = placed({
      a: { top: 0, left: 0 },
      b: { top: 0, left: 100 },
      c: { top: 100, left: 0 },
      d: { top: 100, left: 100 },
    });
    expect(entryToward(at('b'), 'ArrowDown')).toBe(at('d'));
    expect(entryToward(at('c'), 'ArrowUp')).toBe(at('a'));
    expect(entryToward(at('b'), 'ArrowRight')).toBe(at('c'));
    expect(entryToward(at('b'), 'ArrowLeft')).toBe(at('a'));
    expect(entryToward(at('a'), 'ArrowUp')).toBeNull();
    expect(entryToward(at('d'), 'ArrowDown')).toBeNull();
    pane.remove();
  });

  it('steps through a list of rows in order, and reads the whole page outside a pane', () => {
    const { pane, at } = placed({ a: { top: 0, left: 0 }, b: { top: 30, left: 0 } });
    expect(entryToward(at('a'), 'ArrowDown')).toBe(at('b'));
    pane.removeAttribute(PANE_ATTRIBUTE);
    expect(entryToward(at('b'), 'ArrowUp')).toBe(at('a'));
    pane.remove();
  });

  it('moves nowhere from an entry with no document id after it', () => {
    const selection = selectionOf();
    render(
      <ul {...{ [PANE_ATTRIBUTE]: '' }}>
        <Entry id="a" selection={selection} />
        <li {...{ [ENTRY_ATTRIBUTE]: '' }} />
      </ul>,
    );
    fireEvent.keyDown(screen.getByRole('link', { name: 'Doc a' }), {
      key: 'ArrowDown',
      shiftKey: true,
    });
    expect(selection.rangeTo).not.toHaveBeenCalled();
  });
});
