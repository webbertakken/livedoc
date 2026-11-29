import type { FileChooser, Locator, Page } from '@playwright/test';

// The office shell's menus (docs/specs/004-interface-design/office-shell.md "Menu bar"), as a person reaches them:
// a name on the menu bar, then a submenu's row, then the item. Returns the item, for the caller to press.
export async function officeMenuItem(page: Page, path: readonly string[]): Promise<Locator> {
  const [menu, ...rest] = path;
  await page
    .getByRole('menubar', { name: 'Menu bar' })
    .getByRole('menuitem', { name: menu })
    .click();
  const last = rest.pop()!;
  for (const submenu of rest)
    await page.getByRole('menuitem', { name: submenu, exact: true }).click();
  // A checkable item (an alignment, Keep with next) is a radio or a checkbox item.
  return page
    .getByRole('menuitem', { name: last, exact: true })
    .or(page.getByRole('menuitemradio', { name: last, exact: true }))
    .or(page.getByRole('menuitemcheckbox', { name: last, exact: true }));
}

// A text document's File > Open, to a file from the computer (docs/specs/034-text-documents/files-and-print.md
// "Opening"): the Open a file dialog's Upload tab, then Browse. Returns the chooser, for the caller to give a file.
export async function textDocumentFileChooser(page: Page): Promise<FileChooser> {
  await (await officeMenuItem(page, ['File', 'Open'])).click();
  const dialog = page.getByRole('dialog', { name: 'Open a file' });
  await dialog.getByRole('tab', { name: 'Upload' }).click();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    dialog.getByRole('button', { name: 'Browse' }).click(),
  ]);
  return chooser;
}
