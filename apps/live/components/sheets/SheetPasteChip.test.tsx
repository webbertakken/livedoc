// @vitest-environment jsdom
// The Paste formatting chip (docs/specs/029-sheets/grid-and-editing.md "Clipboard", D822): after an Editor's paste
// carrying formats, a chip by the pasted range opens Keep Source Formatting, Paste Values Only and Paste Format Only;
// a pick rewrites the pasted cells over the cells as they were; a change to them, a move away or Escape puts it away.
import { act, fireEvent, within } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { cellKey, single, typeInto } from '@livedoc/sheets';
import { installGridDom, mountGrid } from './sheet-grid-test-utils';
import { PASTE_CHIP_LABEL } from './SheetPasteChip';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

let restore: () => void;
beforeAll(() => {
  restore = installGridDom();
});
afterAll(() => restore());

type Mounted = Awaited<ReturnType<typeof mountGrid>>;

// A DataTransfer as a clipboard event carries it.
function transfer() {
  const data = new Map<string, string>();
  return {
    setData: (t: string, v: string) => void data.set(t, v),
    getData: (t: string) => data.get(t) ?? '',
  } as unknown as DataTransfer;
}

const cell = (h: Mounted, r: number, c: number) => {
  const s = h.store.sheet(h.sheetId)!;
  return s.cells.get(cellKey(s.layout.rows[r]!, s.layout.cols[c]!));
};
const chip = (h: Mounted) => within(h.container).queryByRole('button', { name: PASTE_CHIP_LABEL });
const select = (h: Mounted, r: number, c: number) =>
  act(() => h.c().setSelection(single({ r, c })));

// A1 (bold 1) copied and pasted on C4, which was italic `was`.
async function pasted(opts: { canShape?: boolean } = {}) {
  const h = await mountGrid({
    cells: { A1: '1', C4: 'was' },
    formats: { A1: { b: true }, C4: { i: true } },
    ...(opts.canShape === undefined ? {} : { canShape: opts.canShape }),
  });
  const dt = transfer();
  fireEvent.copy(h.grid, { clipboardData: dt });
  select(h, 3, 2);
  fireEvent.paste(h.grid, { clipboardData: dt });
  return h;
}

const pick = (h: Mounted, name: string) => {
  fireEvent.click(chip(h)!);
  const menu = within(document.body).getByRole('menu', { name: PASTE_CHIP_LABEL });
  const item = within(menu).getByRole('menuitemradio', { name: new RegExp(name) });
  // A press on the menu stays in it: the grid under it never takes it as a press on a cell.
  fireEvent.pointerDown(item, { button: 0, pointerId: 1 });
  fireEvent.click(item);
};

describe('the Paste formatting chip', () => {
  it('shows after a paste carrying formats, Keep Source Formatting ticked', async () => {
    const h = await pasted();
    expect(cell(h, 3, 2)).toMatchObject({ format: { b: true } });
    fireEvent.click(chip(h)!);
    const menu = within(document.body).getByRole('menu', { name: PASTE_CHIP_LABEL });
    const items = within(menu).getAllByRole('menuitemradio');
    expect(items.map((i) => i.textContent)).toEqual([
      expect.stringContaining('Keep Source Formatting'),
      expect.stringContaining('Paste Values Only'),
      expect.stringContaining('Paste Format Only'),
    ]);
    expect(items.map((i) => i.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false']);
    expect(items[1]!.textContent).toContain('Ctrl+Shift+V');
  });

  it('Paste Values Only keeps the cells’ own formats; Paste Format Only their own inputs', async () => {
    const h = await pasted();
    pick(h, 'Paste Values Only');
    expect(cell(h, 3, 2)).toMatchObject({ input: { n: 1 }, format: { i: true } });
    expect(cell(h, 3, 2)?.format?.b).toBeUndefined();
    expect(h.announced.at(-1)).toBe('Paste Values Only');
    pick(h, 'Paste Format Only');
    expect(cell(h, 3, 2)).toMatchObject({ input: { s: 'was' }, format: { b: true } });
    pick(h, 'Keep Source Formatting');
    expect(cell(h, 3, 2)).toMatchObject({ input: { n: 1 }, format: { b: true } });
  });

  it('goes once a pasted cell changes again, and stays gone', async () => {
    const h = await pasted();
    const typed = typeInto(h.c().workbook, h.sheetId, { r: 3, c: 2 }, '7')!;
    if (!typed.ok) throw new Error('typed');
    act(() => void h.store.write(h.sheetId, typed.write));
    expect(chip(h)).toBeNull();
    select(h, 0, 0);
    select(h, 3, 2);
    expect(chip(h)).toBeNull();
  });

  it('goes when the active cell leaves the range, or on Escape in it', async () => {
    const h = await pasted();
    select(h, 0, 0);
    expect(chip(h)).toBeNull();
    select(h, 3, 2);
    expect(chip(h)).toBeNull();
    const again = await pasted();
    fireEvent.keyDown(chip(again)!, { key: 'Escape' });
    expect(chip(again)).toBeNull();
  });

  it('is never offered for a paste with no formats, nor to a Participant', async () => {
    const plain = await mountGrid({ cells: { A1: '1' } });
    const dt = transfer();
    fireEvent.copy(plain.grid, { clipboardData: dt });
    select(plain, 3, 2);
    fireEvent.paste(plain.grid, { clipboardData: dt });
    expect(cell(plain, 3, 2)).toMatchObject({ input: { n: 1 } });
    expect(chip(plain)).toBeNull();
    const participant = await pasted({ canShape: false });
    expect(chip(participant)).toBeNull();
  });
});
