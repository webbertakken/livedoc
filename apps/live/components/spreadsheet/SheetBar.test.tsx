// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { stubResizeObserver } from '@/components/sheets/sheet-ui-test-utils';
import { SheetBar } from './SheetBar';
import { createSheetTabChannel, SheetTabContext } from './sheet-tab-channel';
import { SHEET_BAR_FACES_MAX, sheetTabLabel } from './SheetBarTab';
import type { SheetBarActions } from './useSheetBarActions';
import type { DocumentSummary } from '@livedoc/api-schema';
import { apiListDocuments } from '@/lib/api/documents';

vi.mock('@/lib/api/documents', () => ({ apiListDocuments: vi.fn() }));

// docs/specs/029-sheets/surface.md "Sheet bar"; sheet-store.md "Live for everyone": each tab shows who else is on it.

const tabs = [
  { id: 't1', name: 'Sheet1' },
  { id: 't2', name: 'Costs' },
];
// A tab's ▾, hidden from a screen reader (surface.md "Accessibility"): found by its label, as a pointer finds it.
const menuArrow = (name: string) =>
  document.querySelector<HTMLElement>(`[data-sheet-tab-menu][aria-label="${name} menu"]`)!;

const ann = { id: 'ann', name: 'Ann', color: '#e11d48' };
const bob = { id: 'bob', name: 'Bob', color: '#2563eb' };

describe('SheetBar', () => {
  it('keeps room at its end for the selection’s summary', () => {
    const slot = vi.fn<(element: HTMLDivElement | null) => void>();
    render(<SheetBar tabs={tabs} activeId="t1" onSelect={() => {}} summarySlot={slot} />);
    expect((slot.mock.calls[0]![0] as HTMLElement).hasAttribute('data-sheet-summary')).toBe(true);
  });

  it('opens a sheet on a click and moves with the arrows', () => {
    const onSelect = vi.fn();
    render(<SheetBar tabs={tabs} activeId="t1" onSelect={onSelect} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Costs' }));
    expect(onSelect).toHaveBeenCalledWith('t2');
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Sheet1' }), { key: 'ArrowLeft' });
    expect(onSelect).toHaveBeenLastCalledWith('t2');
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Sheet1' }), { key: 'ArrowRight' });
    expect(onSelect).toHaveBeenLastCalledWith('t2');
    // Any other key is the tab's own.
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Sheet1' }), { key: 'a' });
    expect(onSelect).toHaveBeenCalledTimes(3);
  });

  it('shows who is on each sheet, in their colour, and says so', () => {
    render(<SheetBar tabs={tabs} activeId="t1" onSelect={vi.fn()} peers={{ t2: [ann, bob] }} />);
    const costs = screen.getByRole('tab', { name: 'Costs, also here: Ann, Bob' });
    const faces = costs.querySelectorAll('[data-sheet-peer]');
    expect([...faces].map((f) => (f as HTMLElement).style.backgroundColor)).toEqual([
      'rgb(225, 29, 72)',
      'rgb(37, 99, 235)',
    ]);
    expect(
      screen.getByRole('tab', { name: 'Sheet1' }).querySelector('[data-sheet-peer]'),
    ).toBeNull();
  });

  it(`shows ${SHEET_BAR_FACES_MAX} faces at most, counting the rest`, () => {
    const many = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, name: id, color: '#000000' }));
    render(<SheetBar tabs={tabs} activeId="t1" onSelect={vi.fn()} peers={{ t1: many }} />);
    const tab = screen.getByRole('tab', { name: /^Sheet1, also here/ });
    expect(tab.querySelectorAll('[data-sheet-peer]')).toHaveLength(SHEET_BAR_FACES_MAX);
    expect(tab.textContent).toContain('+2');
  });

  it('names a tab alone when nobody else is on it', () => {
    expect(sheetTabLabel('Sheet1', [])).toBe('Sheet1');
  });
});

// spreadsheet.md "Sheets in the sheet bar"; surface.md "Sheet bar" (D172, D174, D175).
function bar(over: Partial<SheetBarActions> = {}): SheetBarActions {
  return {
    canChange: true,
    renaming: null,
    startRename: vi.fn(),
    renameOpen: vi.fn(),
    add: vi.fn(),
    withdraw: vi.fn(),
    duplicate: vi.fn(),
    rename: vi.fn(() => true),
    remove: vi.fn(),
    move: vi.fn(),
    moveBy: vi.fn(),
    colour: vi.fn(),
    hide: vi.fn(),
    show: vi.fn(),
    importSheets: vi.fn(),
    listing: false,
    listSheets: vi.fn(),
    menuAsked: false,
    askMenu: vi.fn(),
    hiddenCount: 0,
    ...over,
  };
}

// A menu's item: a button, or an aria-disabled span when dimmed.
const menuItem = (name: string) =>
  screen
    .getByText(name, { selector: 'button, [aria-disabled], button *, [aria-disabled] *' })
    .closest('button, [aria-disabled]') as HTMLElement;

const flushFrames = () =>
  act(async () => {
    await new Promise((r) => requestAnimationFrame(() => r(null)));
  });

describe('SheetBar changes', () => {
  beforeAll(stubResizeObserver);

  it('adds a sheet after the last for an Editor, and shows no Add Sheet otherwise', () => {
    const actions = bar();
    const { rerender } = render(
      <SheetBar tabs={tabs} activeId="t1" onSelect={vi.fn()} actions={actions} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Add Sheet' }));
    expect(actions.add).toHaveBeenCalledWith('end');
    rerender(
      <SheetBar tabs={tabs} activeId="t1" onSelect={vi.fn()} actions={bar({ canChange: false })} />,
    );
    expect(screen.queryByRole('button', { name: 'Add Sheet' })).toBeNull();
  });

  // surface.md "Accessibility": the list holds only its tabs; each tab says it has a menu, its arrow is the pointer's.
  it('holds only tabs in its list, each saying it has a menu', () => {
    render(<SheetBar tabs={tabs} activeId="t1" onSelect={vi.fn()} actions={bar()} />);
    const list = screen.getByRole('tablist', { name: 'Sheets' });
    expect(within(list).queryAllByRole('button')).toEqual([]);
    expect(within(list).getAllByRole('tab')).toHaveLength(2);
    expect(screen.getByRole('tab', { name: 'Costs' }).getAttribute('aria-haspopup')).toBe('menu');
  });

  it('opens a tab’s menu by its arrow, a right-click and Shift+F10, and runs its items', () => {
    const actions = bar();
    render(<SheetBar tabs={tabs} activeId="t1" onSelect={vi.fn()} actions={actions} />);
    fireEvent.click(menuArrow('Costs'));
    fireEvent.click(menuItem('Duplicate'));
    expect(actions.duplicate).toHaveBeenCalledWith('t2');
    expect(screen.queryByText('Duplicate')).toBeNull();
    fireEvent.contextMenu(screen.getByRole('tab', { name: 'Sheet1' }), { clientX: 5, clientY: 5 });
    fireEvent.click(menuItem('Delete'));
    expect(actions.remove).toHaveBeenCalledWith('t1');
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Sheet1' }), { key: 'F10', shiftKey: true });
    fireEvent.click(menuItem('Rename'));
    expect(actions.startRename).toHaveBeenCalledWith('t1');
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Sheet1' }), { key: 'ContextMenu' });
    expect(menuItem('Rename')).toBeTruthy();
  });

  it('dims what is not built, what the role may not use, and Delete on the last sheet', () => {
    const { unmount } = render(
      <SheetBar tabs={tabs} activeId="t1" onSelect={vi.fn()} actions={bar({ canChange: false })} />,
    );
    fireEvent.click(menuArrow('Sheet1'));
    for (const name of [
      'Delete',
      'Duplicate',
      'Rename',
      'Copy To',
      'Change Colour',
      'Hide Sheet',
      'Protect Sheet',
      // Nobody listening for it: a Viewer's, or This Browser's, sheets (D809).
      'View Comments',
      'Move Right',
    ])
      expect(menuItem(name).getAttribute('aria-disabled')).toBe('true');
    unmount();
    render(<SheetBar tabs={tabs.slice(0, 1)} activeId="t1" onSelect={vi.fn()} actions={bar()} />);
    fireEvent.click(menuArrow('Sheet1'));
    expect(menuItem('Delete').getAttribute('aria-disabled')).toBe('true');
    expect(menuItem('Hide Sheet').getAttribute('aria-disabled')).toBe('true');
    expect(menuItem('Duplicate').getAttribute('aria-disabled')).toBe(null);
  });

  // spreadsheet.md "Sheets in the sheet bar" (D809): the open sheet's panels hear Protect Sheet and View Comments.
  it('asks the open sheet for Protect Sheet and View Comments on the tab, where they are heard', () => {
    const channel = createSheetTabChannel();
    const protect = vi.fn();
    const comments = vi.fn();
    channel.listen('protect', protect);
    channel.listen('view-comments', comments);
    render(
      <SheetTabContext.Provider value={channel}>
        <SheetBar tabs={tabs} activeId="t1" onSelect={vi.fn()} actions={bar()} />
      </SheetTabContext.Provider>,
    );
    fireEvent.click(menuArrow('Costs'));
    fireEvent.click(menuItem('View Comments'));
    expect(comments).toHaveBeenCalledWith('t2');
    fireEvent.click(menuArrow('Sheet1'));
    fireEvent.click(menuItem('Protect Sheet'));
    expect(protect).toHaveBeenCalledWith('t1');
    act(() => channel.listen('view-comments', null));
    fireEvent.click(menuArrow('Costs'));
    expect(menuItem('View Comments').getAttribute('aria-disabled')).toBe('true');
  });

  it('opens no menu while the sheets are not reachable', () => {
    render(<SheetBar tabs={tabs} activeId="t1" onSelect={vi.fn()} />);
    fireEvent.click(menuArrow('Sheet1'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('renames on a double-click for an Editor only', () => {
    const actions = bar();
    const { rerender } = render(
      <SheetBar tabs={tabs} activeId="t1" onSelect={vi.fn()} actions={actions} />,
    );
    fireEvent.doubleClick(screen.getByRole('tab', { name: 'Costs' }));
    expect(actions.startRename).toHaveBeenCalledWith('t2');
    const viewer = bar({ canChange: false });
    rerender(<SheetBar tabs={tabs} activeId="t1" onSelect={vi.fn()} actions={viewer} />);
    fireEvent.doubleClick(screen.getByRole('tab', { name: 'Costs' }));
    expect(viewer.startRename).not.toHaveBeenCalled();
  });

  it('saves a name by Enter and keeps it by Escape, then hands focus back to the tab (D172)', async () => {
    const actions = bar({ renaming: 't2' });
    const { rerender } = render(
      <SheetBar tabs={tabs} activeId="t1" onSelect={vi.fn()} actions={actions} />,
    );
    const field = screen.getByRole<HTMLInputElement>('textbox', { name: 'Sheet name' });
    await flushFrames();
    expect(document.activeElement).toBe(field);
    expect(field.selectionEnd! - field.selectionStart!).toBe('Costs'.length);
    fireEvent.keyDown(field, { key: 'a' });
    fireEvent.change(field, { target: { value: 'Q3' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    // Leaving after Enter saves nothing twice.
    fireEvent.blur(field);
    expect(actions.rename).toHaveBeenCalledTimes(1);
    expect(actions.rename).toHaveBeenCalledWith('t2', 'Q3');
    expect(actions.startRename).toHaveBeenCalledWith(null);
    rerender(
      <SheetBar tabs={tabs} activeId="t1" onSelect={vi.fn()} actions={bar({ renaming: null })} />,
    );
    await flushFrames();
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Costs' }));
    const kept = bar({ renaming: 't1' });
    rerender(<SheetBar tabs={tabs} activeId="t1" onSelect={vi.fn()} actions={kept} />);
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Sheet name' }), { key: 'Escape' });
    expect(kept.rename).not.toHaveBeenCalled();
    expect(kept.startRename).toHaveBeenCalledWith(null);
  });

  it('saves a name when the field is left', () => {
    const actions = bar({ renaming: 't1' });
    render(<SheetBar tabs={tabs} activeId="t1" onSelect={vi.fn()} actions={actions} />);
    const field = screen.getByRole('textbox', { name: 'Sheet name' });
    fireEvent.change(field, { target: { value: 'Data' } });
    fireEvent.blur(field);
    expect(actions.rename).toHaveBeenCalledWith('t1', 'Data');
  });
});

// spreadsheet.md "Sheets in the sheet bar": Move Right, Move Left and a drag (D176).
// spreadsheet.md "Sheets in the sheet bar"; surface.md "Sheet bar" (D177-D181).
describe('SheetBar colours and hidden sheets', () => {
  beforeAll(stubResizeObserver);
  const three = [...tabs, { id: 't3', name: 'Notes' }];

  it("draws a tab's colour as its underline, and leaves hidden tabs out but the open one (D179)", () => {
    const looks = {
      t1: { hidden: true as const },
      t2: { colour: '#1a73e8' },
      t3: { hidden: true as const },
    };
    render(
      <SheetBar tabs={three} activeId="t1" onSelect={vi.fn()} actions={bar()} looks={looks} />,
    );
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Sheet1', 'Costs']);
    const costs = screen
      .getByRole('tab', { name: 'Costs' })
      .closest<HTMLElement>('[data-sheet-tab-face]')!;
    expect(costs.dataset.sheetTabColour).toBe('#1a73e8');
    expect(costs.querySelector<HTMLElement>('[aria-hidden="true"]')!.style.backgroundColor).toBe(
      'rgb(26, 115, 232)',
    );
    // Move Left and Right count the tabs shown.
    fireEvent.click(menuArrow('Costs'));
    expect(menuItem('Move Right').getAttribute('aria-disabled')).toBe('true');
  });

  // surface.md "Sheet bar" (D818): Alt+Shift+S asks for the open sheet's menu, opened at its tab.
  it('opens the open sheet’s menu when asked, and takes the request', () => {
    const actions = bar({ menuAsked: true, askMenu: vi.fn() });
    render(<SheetBar tabs={tabs} activeId="t2" onSelect={vi.fn()} actions={actions} />);
    expect(screen.getByRole('dialog', { name: 'Costs menu' })).toBeTruthy();
    expect(menuItem('Duplicate')).toBeTruthy();
    expect(actions.askMenu).toHaveBeenCalledWith(false);
  });

  it('opens no menu when nothing asks', () => {
    render(<SheetBar tabs={tabs} activeId="t2" onSelect={vi.fn()} actions={bar()} />);
    expect(screen.queryByRole('dialog', { name: 'Costs menu' })).toBeNull();
  });

  it('hides a sheet from its menu', () => {
    const actions = bar();
    render(<SheetBar tabs={tabs} activeId="t1" onSelect={vi.fn()} actions={actions} />);
    fireEvent.click(menuArrow('Costs'));
    fireEvent.click(menuItem('Hide Sheet'));
    expect(actions.hide).toHaveBeenCalledWith('t2');
  });

  it('opens the one colour picker on the tab: a pick and Reset write it', () => {
    const actions = bar();
    render(
      <SheetBar
        tabs={tabs}
        activeId="t1"
        onSelect={vi.fn()}
        actions={actions}
        looks={{ t2: { colour: '#1a73e8' } }}
      />,
    );
    fireEvent.click(menuArrow('Costs'));
    fireEvent.click(menuItem('Change Colour'));
    const picker = () => screen.getByRole('group', { name: 'Colour of Costs' });
    fireEvent.click(within(picker()).getByRole('button', { name: 'Reset' }));
    expect(actions.colour).toHaveBeenCalledWith('t2', null);
    expect(screen.queryByRole('group', { name: 'Colour of Costs' })).toBeNull();
    fireEvent.click(menuArrow('Sheet1'));
    fireEvent.click(menuItem('Change Colour'));
    fireEvent.click(
      within(screen.getByRole('group', { name: 'Colour of Sheet1' })).getAllByRole('button', {
        name: 'Red',
      })[1]!,
    );
    expect(actions.colour).toHaveBeenLastCalledWith('t1', expect.stringMatching(/^#[0-9a-f]{6}$/));
  });

  it('lists every sheet in All Sheets, the open one ticked, a hidden one shown and opened (D180)', () => {
    const onSelect = vi.fn();
    const actions = bar();
    const looks = { t3: { hidden: true as const } };
    const { rerender } = render(
      <SheetBar tabs={three} activeId="t1" onSelect={onSelect} actions={actions} looks={looks} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'All Sheets' }));
    expect(actions.listSheets).toHaveBeenCalledWith(true);
    const open = bar({ listing: true, listSheets: vi.fn() });
    rerender(
      <SheetBar tabs={three} activeId="t1" onSelect={onSelect} actions={open} looks={looks} />,
    );
    const list = screen.getByRole('dialog', { name: 'All Sheets' });
    const rows = [...list.querySelectorAll<HTMLElement>('[data-all-sheets]')];
    expect(rows.map((r) => r.textContent)).toEqual(['✓Sheet1', 'Costs', 'NotesHidden']);
    expect(rows[0]!.getAttribute('aria-current')).toBe('true');
    fireEvent.click(rows[1]!);
    expect(onSelect).toHaveBeenCalledWith('t2');
    expect(open.listSheets).toHaveBeenCalledWith(false);
    fireEvent.click(rows[2]!);
    expect(open.show).toHaveBeenCalledWith('t3');
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('dims a hidden sheet in All Sheets for a Participant or a Viewer (D178)', () => {
    const viewer = bar({ canChange: false, listing: true });
    render(
      <SheetBar
        tabs={three}
        activeId="t1"
        onSelect={vi.fn()}
        actions={viewer}
        looks={{ t3: { hidden: true } }}
      />,
    );
    const notes = document.querySelector<HTMLElement>('[data-all-sheets="t3"]')!;
    expect(notes.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(notes);
    expect(viewer.show).not.toHaveBeenCalled();
  });
});

// spreadsheet.md "Sheets in the sheet bar": Copy To, everyone's (D183, D186).
describe('SheetBar Copy To', () => {
  beforeAll(stubResizeObserver);

  it('copies to a new spreadsheet, or opens the picker and copies to the one picked', async () => {
    vi.mocked(apiListDocuments).mockResolvedValue([
      { id: 'p1', name: 'Plans', spreadsheet: true } as DocumentSummary,
    ]);
    const copyTo = {
      ownerId: 'o',
      documentId: 'here',
      picking: null,
      pick: vi.fn(),
      copy: vi.fn(),
    };
    const { rerender } = render(
      <SheetBar
        tabs={tabs}
        activeId="t1"
        onSelect={vi.fn()}
        actions={bar({ canChange: false })}
        copyTo={copyTo}
      />,
    );
    fireEvent.click(menuArrow('Costs'));
    fireEvent.click(menuItem('Copy To'));
    fireEvent.click(menuItem('New Spreadsheet'));
    expect(copyTo.copy).toHaveBeenCalledWith('t2', { kind: 'new' });
    fireEvent.click(menuArrow('Costs'));
    fireEvent.click(menuItem('Copy To'));
    fireEvent.click(menuItem('Existing Spreadsheet'));
    expect(copyTo.pick).toHaveBeenCalledWith('t2');
    const picking = { ...copyTo, picking: 't2' };
    rerender(
      <SheetBar
        tabs={tabs}
        activeId="t1"
        onSelect={vi.fn()}
        actions={bar({ canChange: false })}
        copyTo={picking}
      />,
    );
    expect(screen.getByRole('heading', { name: 'Copy Costs to' })).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: 'Plans' }));
    expect(copyTo.pick).toHaveBeenLastCalledWith(null);
    expect(copyTo.copy).toHaveBeenLastCalledWith('t2', {
      kind: 'existing',
      documentId: 'p1',
      name: 'Plans',
    });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(copyTo.pick).toHaveBeenCalledTimes(3);
  });
});

describe('SheetBar moves', () => {
  beforeAll(stubResizeObserver);

  it('moves a sheet one place from its menu, dimmed at the end it cannot pass', () => {
    const actions = bar();
    render(<SheetBar tabs={tabs} activeId="t1" onSelect={vi.fn()} actions={actions} />);
    fireEvent.click(menuArrow('Sheet1'));
    expect(menuItem('Move Left').getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(menuItem('Move Right'));
    expect(actions.moveBy).toHaveBeenCalledWith('t1', 1);
    fireEvent.click(menuArrow('Costs'));
    fireEvent.click(menuItem('Move Left'));
    expect(actions.moveBy).toHaveBeenLastCalledWith('t2', -1);
  });

  // jsdom lays nothing out: each tab is 100 px wide, side by side from 0.
  function laidOut() {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      const faces = [...document.querySelectorAll('[data-sheet-tab-face]')];
      const i = faces.indexOf(this);
      const left = i < 0 ? 0 : i * 100;
      return { left, right: left + 100, width: 100, top: 0, bottom: 30, height: 30 } as DOMRect;
    });
  }

  it('drags a tab past 4 px to where it is let go, showing where it lands', () => {
    laidOut();
    const actions = bar();
    const three = [...tabs, { id: 't3', name: 'Notes' }];
    render(<SheetBar tabs={three} activeId="t1" onSelect={vi.fn()} actions={actions} />);
    const face = screen.getByRole('tab', { name: 'Sheet1' }).closest('[data-sheet-tab-face]')!;
    fireEvent.pointerDown(face, { button: 0, clientX: 50 });
    fireEvent.pointerMove(window, { clientX: 53 });
    expect(document.querySelector('[data-sheet-drop-line]')).toBeNull();
    fireEvent.pointerMove(window, { clientX: 260 });
    const line = document.querySelector<HTMLElement>('[data-sheet-drop-line]')!;
    expect(line.style.left).toBe('300px');
    fireEvent.pointerUp(window);
    expect(actions.move).toHaveBeenCalledWith('t1', 't3');
    expect(document.querySelector('[data-sheet-drop-line]')).toBeNull();
    // Back to the front, a line before the first tab.
    const notes = screen.getByRole('tab', { name: 'Notes' }).closest('[data-sheet-tab-face]')!;
    fireEvent.pointerDown(notes, { button: 0, clientX: 250 });
    fireEvent.pointerMove(window, { clientX: 10 });
    expect(document.querySelector<HTMLElement>('[data-sheet-drop-line]')!.style.left).toBe('0px');
    fireEvent.pointerUp(window);
    expect(actions.move).toHaveBeenLastCalledWith('t3', null);
    vi.restoreAllMocks();
  });

  it('moves nothing let go where it was, on Escape, on a click, or for a Viewer', () => {
    laidOut();
    const actions = bar();
    const { rerender } = render(
      <SheetBar tabs={tabs} activeId="t1" onSelect={vi.fn()} actions={actions} />,
    );
    const face = () =>
      screen.getByRole('tab', { name: 'Sheet1' }).closest('[data-sheet-tab-face]')!;
    fireEvent.pointerDown(face(), { button: 0, clientX: 50 });
    fireEvent.pointerMove(window, { clientX: 90 });
    fireEvent.pointerUp(window);
    fireEvent.pointerDown(face(), { button: 0, clientX: 50 });
    fireEvent.pointerMove(window, { clientX: 190 });
    fireEvent.keyDown(window, { key: 'a' });
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(document.querySelector('[data-sheet-drop-line]')).toBeNull();
    fireEvent.pointerMove(window, { clientX: 195 });
    fireEvent.pointerUp(window);
    fireEvent.pointerDown(face(), { button: 0, clientX: 50 });
    fireEvent.pointerUp(window);
    fireEvent.pointerDown(face(), { button: 2, clientX: 50 });
    rerender(
      <SheetBar tabs={tabs} activeId="t1" onSelect={vi.fn()} actions={bar({ canChange: false })} />,
    );
    fireEvent.pointerDown(face(), { button: 0, clientX: 50 });
    fireEvent.pointerMove(window, { clientX: 190 });
    expect(document.querySelector('[data-sheet-drop-line]')).toBeNull();
    expect(actions.move).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });
});

// plan-links.md "Form responses": a sheet a form writes to wears the form mark, and its menu leads with Unlink Form.
describe('SheetBar forms', () => {
  beforeAll(stubResizeObserver);

  it('marks the tab a form writes to, and says so', () => {
    render(
      <SheetBar
        tabs={tabs}
        activeId="t1"
        onSelect={vi.fn()}
        formLinks={{ takes: new Set(['t2']), unlink: vi.fn(), formOn: () => null }}
      />,
    );
    const costs = screen.getByRole('tab', { name: 'Costs, takes responses from a form' });
    expect(costs.querySelector('[data-sheet-tab-form]')).toBeTruthy();
    expect(
      screen.getByRole('tab', { name: 'Sheet1' }).querySelector('[data-sheet-tab-form]'),
    ).toBeNull();
    expect(sheetTabLabel('Costs', [ann], true)).toBe(
      'Costs, takes responses from a form, also here: Ann',
    );
  });

  it('unlinks the form from its sheet’s menu, an Editor only', () => {
    const unlink = vi.fn();
    const { unmount } = render(
      <SheetBar
        tabs={tabs}
        activeId="t1"
        onSelect={vi.fn()}
        actions={bar()}
        formLinks={{ takes: new Set(['t2']), unlink, formOn: () => null }}
      />,
    );
    fireEvent.click(menuArrow('Sheet1'));
    expect(screen.queryByText('Unlink Form')).toBeNull();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    unmount();
    const second = render(
      <SheetBar
        tabs={tabs}
        activeId="t1"
        onSelect={vi.fn()}
        actions={bar()}
        formLinks={{ takes: new Set(['t2']), unlink, formOn: () => null }}
      />,
    );
    fireEvent.click(menuArrow('Costs'));
    fireEvent.click(menuItem('Unlink Form'));
    expect(unlink).toHaveBeenCalledWith('t2');
    second.unmount();
    render(
      <SheetBar
        tabs={tabs}
        activeId="t1"
        onSelect={vi.fn()}
        actions={bar({ canChange: false })}
        formLinks={{ takes: new Set(['t2']), unlink: null, formOn: () => null }}
      />,
    );
    fireEvent.click(menuArrow('Costs'));
    expect(menuItem('Unlink Form').getAttribute('aria-disabled')).toBe('true');
  });
});
