'use client';

// Edit > Create links from addresses (docs/specs/035-pdf-documents/objects.md "Links": Create links from addresses):
// the pages read in turn for addresses no link covers, listed each checked; Create links makes a link a line of every
// one still checked, as one step of undo. Cancel stops a reading and makes nothing. An Editor's, in Editing.
import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import type * as Y from 'yjs';
import { PdfChangeset } from '@livedoc/pdf-documents';
import {
  PdfAddressLinksDialog,
  type PdfAddressLinksShown,
} from '@/components/pdf-document/PdfAddressLinksDialog';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';
import {
  addressLinkChanges,
  readAddresses,
  type PdfAddressEdits,
  type PdfAddressLinksLive,
} from './pdf-address-links';
import { CREATE_ADDRESS_LINKS } from './pdf-menus';
import { PDF_LOCAL_ORIGIN, type PdfUndo } from './pdf-undo';

/** What the addresses are read from and the links written to: the open file, its live changes and undo. */
export type PdfAddressLinksWrite = PdfAddressLinksLive & {
  readonly binding: { readonly doc: Y.Doc };
  readonly undo: Pick<PdfUndo, 'step'> | null;
};

/** Said where the pages cannot be read, or the links not made (objects.md "Errors"). */
export const ADDRESSES_FAILED = "The addresses couldn't be read. Try again.";
export const ADDRESS_LINKS_FAILED = "The links couldn't be made. Try again.";

const everyOf = (count: number): ReadonlySet<number> =>
  new Set(Array.from({ length: count }, (_none, at) => at));

export function usePdfAddressLinks(
  live: PdfAddressLinksWrite | null,
  offered: boolean,
  edits: PdfAddressEdits,
  // Says what went wrong.
  onProblem: (problem: string) => void,
): { actions: OfficeActions; dialog: ReactNode } {
  const [shown, setShown] = useState<PdfAddressLinksShown | null>(null);
  // The reading going on; a new one, or closing, makes an older one's pages go unheard.
  const reading = useRef(0);

  const close = useCallback(() => {
    reading.current += 1;
    setShown(null);
  }, []);

  const start = useCallback(() => {
    if (!live) return;
    reading.current += 1;
    const run = reading.current;
    const of = live.pages.length;
    setShown({ kind: 'reading', read: 0, of });
    const told = (read: number) => {
      if (reading.current !== run) return false;
      setShown({ kind: 'reading', read, of });
      return true;
    };
    readAddresses(live, edits, told).then(
      (found) => {
        if (!found || reading.current !== run) return;
        debugLog(
          `[pdf] addresses-found count=${found.found.length} pages=${of} unread=${found.unread.length} cut=${found.cut}`,
        );
        setShown({ kind: 'listed', found, checked: everyOf(found.found.length) });
      },
      (error: unknown) => {
        debugLog('[pdf] addresses-failed', error);
        if (reading.current !== run) return;
        setShown(null);
        onProblem(ADDRESSES_FAILED);
      },
    );
  }, [live, edits, onProblem]);

  const check = useCallback((at: number, on: boolean) => {
    setShown((was) => {
      if (was?.kind !== 'listed') return was;
      const checked = new Set(was.checked);
      if (on) checked.add(at);
      else checked.delete(at);
      return { ...was, checked };
    });
  }, []);
  const checkAll = useCallback((on: boolean) => {
    setShown((was) =>
      was?.kind === 'listed'
        ? { ...was, checked: on ? everyOf(was.found.found.length) : new Set() }
        : was,
    );
  }, []);

  const create = useCallback(() => {
    if (!live || shown?.kind !== 'listed') return;
    const chosen = shown.found.found.filter((_each, at) => shown.checked.has(at));
    close();
    addressLinkChanges(live, chosen).then(
      (changes) => {
        const first = live.pages[chosen[0]?.index ?? 0]?.name;
        if (changes.length === 0 || !first) return;
        const apply = () => {
          const result = PdfChangeset.apply(live.binding.doc, changes, PDF_LOCAL_ORIGIN);
          return result.ok ? null : result.refusal;
        };
        const refusal = live.undo ? live.undo.step({ page: first }, apply) : apply();
        if (refusal) {
          debugLog(
            `[pdf] object-edit-failed page=${(chosen[0]?.index ?? 0) + 1} reason=${refusal}`,
          );
          onProblem(ADDRESS_LINKS_FAILED);
          return;
        }
        track('Pdf', 'Added', 'AddressLinks');
        debugLog(`[pdf] address-links-added count=${chosen.length} links=${changes.length}`);
      },
      (error: unknown) => {
        debugLog('[pdf] address-links-failed', error);
        onProblem(ADDRESS_LINKS_FAILED);
      },
    );
  }, [live, shown, close, onProblem]);

  const actions = useMemo(
    (): OfficeActions => (offered && live ? { [CREATE_ADDRESS_LINKS]: { run: start } } : {}),
    [offered, live, start],
  );
  const dialog = (
    <PdfAddressLinksDialog
      shown={offered ? shown : null}
      onCheck={check}
      onCheckAll={checkAll}
      onCreate={create}
      onClose={close}
    />
  );
  return { actions, dialog };
}
