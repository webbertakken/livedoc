import type { Page } from '@playwright/test';

// Reaching a spreadsheet's cells as a person does on the device at hand (docs/specs/029-sheets/surface.md "Phone and
// tablet"): by the Name box where it shows, and by a tap on the drawn cell on a phone, whose formula bar shows only
// while a cell is edited.

/** A cell's centre on the screen, from its drawn column and row headers (1-based, as A1 is 1, 1). */
export async function cellCentre(page: Page, col: number, row: number) {
  const drawn = (role: string, axis: string, n: number) =>
    page.locator(`[role="${role}"][aria-${axis}index="${n}"]:not(.sr-only *)`).boundingBox();
  const letter = await drawn('columnheader', 'col', col);
  const number = await drawn('rowheader', 'row', row);
  return { x: letter!.x + letter!.width / 2, y: number!.y + number!.height / 2 };
}

/** Selects one cell (A1 to Z99): its name in the Name box, or a tap on it where the Name box is not shown. */
export async function selectCell(page: Page, cell: string): Promise<void> {
  const nameBox = page.getByRole('textbox', { name: 'Name box' });
  if (await nameBox.isVisible()) {
    await nameBox.fill(cell);
    await nameBox.press('Enter');
    return;
  }
  const [, letter, number] = /^([A-Z])(\d+)$/.exec(cell)!;
  const at = await cellCentre(page, letter!.charCodeAt(0) - 64, Number(number));
  await page.touchscreen.tap(at.x, at.y);
}
