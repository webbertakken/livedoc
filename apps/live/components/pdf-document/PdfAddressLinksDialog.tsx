'use client';

// Create links from addresses (docs/specs/035-pdf-documents/objects.md "Links": Create links from addresses): the pages
// read in turn, said as it goes; then every address found that no link covers, each checked, with its page, and
// Create links for those still checked. Where none was found it says so, with OK alone.
import { Button } from '@livedoc/ui';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import { PDF_ADDRESS_LINKS_MAX } from '@livedoc/pdf-documents';
import type { PdfAddressesRead } from '@/lib/pdf-document/pdf-address-links';

export const ADDRESS_LINKS_TITLE = 'Create links from addresses';
export const NO_ADDRESSES = "No addresses were found that aren't linked already.";
export const ADDRESSES_CUT = `This PDF has more addresses than LiveDoc lists (${PDF_ADDRESS_LINKS_MAX.toLocaleString('en-GB')}).`;

/** What the dialog shows: the pages being read, or what was found and which are checked. */
export type PdfAddressLinksShown =
  | { readonly kind: 'reading'; readonly read: number; readonly of: number }
  | {
      readonly kind: 'listed';
      readonly found: PdfAddressesRead;
      readonly checked: ReadonlySet<number>;
    };

/** "Create 3 links", "Create 1 link". */
export const createLabel = (count: number): string =>
  `Create ${count} ${count === 1 ? 'link' : 'links'}`;

const CHECKBOX = 'size-icon-row shrink-0 accent-(--office-primary)';
const TEXT_BUTTON =
  'touch-target relative rounded-control px-1 text-body text-(--office-primary) underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-(--office-focus)';

export function PdfAddressLinksDialog({
  shown,
  onCheck,
  onCheckAll,
  onCreate,
  onClose,
}: {
  shown: PdfAddressLinksShown | null;
  // An address checked or unchecked, by its place in the list.
  onCheck: (at: number, checked: boolean) => void;
  // Select all (true) or Select none (false).
  onCheckAll: (checked: boolean) => void;
  onCreate: () => void;
  // Cancel, ×, Escape or OK: stops a reading and makes nothing.
  onClose: () => void;
}) {
  if (!shown) return null;
  if (shown.kind === 'reading') {
    return (
      <OfficeDialog
        open
        onClose={onClose}
        title={ADDRESS_LINKS_TITLE}
        primary={{ label: 'Create links', onPress: () => {}, disabled: true }}
      >
        <div className="flex flex-col gap-3 pt-1">
          <p role="status" className="text-body">
            Reading page {Math.min(shown.read + 1, shown.of)} of {shown.of}…
          </p>
          <progress
            aria-label="Pages read"
            max={shown.of}
            value={shown.read}
            className="h-1 w-full accent-(--office-primary)"
          />
        </div>
      </OfficeDialog>
    );
  }

  const { found, unread, cut } = shown.found;
  const notes = (
    <>
      {cut ? <p className="text-body text-(--office-muted)">{ADDRESSES_CUT}</p> : null}
      {unread.map((page) => (
        <p key={page} className="text-body text-(--office-muted)">
          {page} couldn’t be read.
        </p>
      ))}
    </>
  );
  if (found.length === 0) {
    return (
      <OfficeDialog open onClose={onClose} title={ADDRESS_LINKS_TITLE}>
        <div className="flex flex-col gap-3 pt-1">
          <p className="text-body">{NO_ADDRESSES}</p>
          {notes}
          <div className="flex justify-end pt-2">
            <Button onClick={onClose}>OK</Button>
          </div>
        </div>
      </OfficeDialog>
    );
  }

  const count = shown.checked.size;
  return (
    <OfficeDialog
      open
      onClose={onClose}
      title={ADDRESS_LINKS_TITLE}
      primary={{ label: createLabel(count), onPress: onCreate, disabled: count === 0 }}
    >
      <div className="flex flex-col gap-2 pt-1">
        <div className="flex gap-3">
          <button type="button" className={TEXT_BUTTON} onClick={() => onCheckAll(true)}>
            Select all
          </button>
          <button type="button" className={TEXT_BUTTON} onClick={() => onCheckAll(false)}>
            Select none
          </button>
        </div>
        <ul
          aria-label="Addresses found"
          className="flex max-h-80 flex-col overflow-y-auto rounded-control border border-(--office-line)"
        >
          {found.map((each, at) => (
            <li key={`${each.index}:${each.span[0]}`}>
              <label className="flex items-start gap-3 px-3 py-2 text-body hover:bg-(--office-hover) pointer-coarse:min-h-11">
                <input
                  type="checkbox"
                  className={`${CHECKBOX} mt-0.5`}
                  checked={shown.checked.has(at)}
                  onChange={(event) => onCheck(at, event.target.checked)}
                />
                <span className="flex min-w-0 flex-col">
                  <span className="break-all">{each.written}</span>
                  <span className="text-(--office-muted)">{each.page}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
        {notes}
      </div>
    </OfficeDialog>
  );
}
