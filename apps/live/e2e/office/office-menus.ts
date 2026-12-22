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
  // A submenu row is looked for in the menu just opened: a row may share a name with a menu of the bar (Pages > Insert).
  let opened: Page | Locator = page.getByRole('menu', { name: menu, exact: true });
  for (const submenu of rest) {
    await opened.getByRole('menuitem', { name: submenu, exact: true }).click();
    opened = page;
  }
  // A checkable item (an alignment, Keep with next) is a radio or a checkbox item.
  return page
    .getByRole('menuitem', { name: last, exact: true })
    .or(page.getByRole('menuitemradio', { name: last, exact: true }))
    .or(page.getByRole('menuitemcheckbox', { name: last, exact: true }));
}

/** A menu's item as the device shows it: on the menu bar, or under the header's More where the bar is folded away. */
export async function officeDeviceMenuItem(page: Page, path: readonly string[]): Promise<Locator> {
  const bar = page.getByRole('menubar', { name: 'Menu bar' });
  if (await bar.isVisible())
    await bar.getByRole('menuitem', { name: path[0], exact: true }).click();
  else {
    await page
      .locator('[data-region="header"]')
      .getByRole('button', { name: 'More', exact: true })
      .click();
    await page.getByRole('menuitem', { name: path[0], exact: true }).click();
  }
  for (const submenu of path.slice(1, -1))
    await page.getByRole('menuitem', { name: submenu, exact: true }).click();
  return page.getByRole('menuitem', { name: path[path.length - 1], exact: true });
}

// A text document's or a PDF's File > Open, to a file from the computer (docs/specs/034-text-documents/
// files-and-print.md "Opening", 035-pdf-documents/files-print-and-sync.md): the Open a file dialog's Upload tab, then
// Browse. Returns the chooser, for the caller to give a file.
export async function officeFileChooser(page: Page): Promise<FileChooser> {
  await (await officeDeviceMenuItem(page, ['File', 'Open'])).click();
  const dialog = page.getByRole('dialog', { name: 'Open a file' });
  await dialog.getByRole('tab', { name: 'Upload' }).click();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    dialog.getByRole('button', { name: 'Browse' }).click(),
  ]);
  return chooser;
}

// A sheet tab's ▾ (docs/specs/029-sheets/surface.md "Accessibility"): the pointer's way to its menu, hidden from a
// screen reader, so found by its label as a pointer finds it.
export function sheetTabArrow(page: Page, sheet: string): Locator {
  return page.locator(`[data-sheet-tab-menu][aria-label="${sheet} menu"]`);
}
