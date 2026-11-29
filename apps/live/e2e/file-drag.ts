import type { JSHandle, Locator, Page } from '@playwright/test';

// Files dragged from the computer onto a page (docs/specs/013-workspace/explorer-file-drop.md), for the file-drop
// specs, guest and signed in alike.

/** A drag of these files, as the operating system hands one to the page. */
export async function filesDrag(
  page: Page,
  files: { name: string; bytes: Uint8Array }[],
): Promise<JSHandle<DataTransfer>> {
  return page.evaluateHandle(
    (list) => {
      const transfer = new DataTransfer();
      for (const { name, base64 } of list) {
        const data = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
        transfer.items.add(new File([data], name));
      }
      return transfer;
    },
    files.map(({ name, bytes }) => ({ name, base64: Buffer.from(bytes).toString('base64') })),
  );
}

/** The drag enters and rests over `target`, as it does before a drop. */
export async function dragOnto(target: Locator, transfer: JSHandle<DataTransfer>) {
  await target.dispatchEvent('dragenter', { dataTransfer: transfer });
  await target.dispatchEvent('dragover', { dataTransfer: transfer });
}
