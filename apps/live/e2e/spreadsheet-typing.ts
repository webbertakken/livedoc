import type { Page } from '@playwright/test';

/** The spreadsheet, once it can be typed in. */
export const READY = '[data-spreadsheet-surface="ready"]';

/** Types into a cell as a person does: its name in the Name box, then the input, then Enter. */
export async function typeInto(page: Page, cell: string, input: string) {
  const nameBox = page.getByRole('textbox', { name: 'Name box' });
  await nameBox.fill(cell);
  await nameBox.press('Enter');
  await page.keyboard.type(input);
  await page.keyboard.press('Enter');
}
