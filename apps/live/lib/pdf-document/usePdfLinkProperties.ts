'use client';

// The selected link's look and lock (docs/specs/035-pdf-documents/objects.md "Links": Look, Link properties, Locked):
// with the Link tool in hand, Format > Link properties opens the side panel Link, which follows the selected link;
// Format > Lock, the marks' check, locks the selected link or unlocks it. Each change is one step of undo; a link of the
// file restyled or locked becomes one LiveDoc added, its look and lock carried. A locked link is not restyled.
import { useCallback, useMemo, useState } from 'react';
import { NamedPlace, type LinkLook, type PageInfo } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';
import { LINK_PROPERTIES, LOCK_MARKS } from './pdf-menus';
import { PDF_PLACE_DELETED, pdfLinkName } from './pdf-link';
import {
  carried,
  lockedOf,
  lookOf,
  PdfLinkChanges,
  type PdfLinkChanged,
  type PdfLinkPressed,
} from './pdf-link-changes';

/** The copy with no link selected. */
export const NO_LINK_COPY = 'Select a link to see its properties.';
/** Where a link of a file or an action goes, as Goes to reads it. */
export const NOT_FOLLOWED_COPY = "This link can't be followed here.";

/** Which of a look's parts a restyle changed, as `[pdf] link-restyled` names it. */
type Restyled = 'visible' | 'invisible' | 'colour' | 'width' | 'style';

export type PdfLinkProperties = {
  readonly open: boolean;
  readonly close: () => void;
  // Grows each time the panel is opened, so its first control takes the focus.
  readonly focusNonce: number;
  // The selected link's, null with none selected.
  readonly link: {
    readonly goesTo: string;
    readonly look: LinkLook | null;
    readonly locked: boolean;
    // Whether its look may change: unlocked, and carried into one LiveDoc added where it is the file's.
    readonly restylable: boolean;
    // Whether it may be locked or unlocked.
    readonly lockable: boolean;
  } | null;
  readonly setLook: (look: LinkLook | null) => void;
  readonly setLocked: (locked: boolean) => void;
  readonly actions: OfficeActions;
};

/**
 * Where a link goes, as Goes to reads it: a named place's name, "Page 3", the address, that its place was deleted,
 * or that it is not followed here.
 */
export function goesToOf(
  pressed: PdfLinkPressed,
  pages: readonly Pick<PageInfo, 'name' | 'label'>[],
  places: readonly NamedPlace[],
): string {
  const target = NamedPlace.resolve(pressed.link.target, places);
  if (target.kind === 'file' || target.kind === 'action') return NOT_FOLLOWED_COPY;
  if (target.kind === 'place-deleted') return PDF_PLACE_DELETED;
  if (target.kind !== 'place') return target.address;
  if (target.place) return NamedPlace.find(places, target.place)?.name ?? PDF_PLACE_DELETED;
  // "Link to page 3" as "Page 3".
  return pdfLinkName(target, pages).replace(/^Link to page/, 'Page');
}

/** Which part of the look moved from `was` to `now`. */
const restyledOf = (was: LinkLook | null, now: LinkLook | null): Restyled =>
  !now
    ? 'invisible'
    : !was
      ? 'visible'
      : was.line !== now.line
        ? 'colour'
        : was.lineWidth !== now.lineWidth
          ? 'width'
          : 'style';

export function usePdfLinkProperties({
  offered,
  chosen,
  pages,
  places,
  change,
}: {
  // The Link tool is in hand in Editing, for a session that may change the page.
  offered: boolean;
  // The selected link as it stands now; null for none.
  chosen: { readonly index: number; readonly pressed: PdfLinkPressed } | null;
  pages: readonly Pick<PageInfo, 'name' | 'label'>[] | null;
  // The named places as listed: Goes to names a place by its name.
  places: readonly NamedPlace[];
  // A link changed, one step of undo; whether it was written.
  change: (index: number, changed: PdfLinkChanged | null) => boolean;
}): PdfLinkProperties {
  const [opened, setOpened] = useState(false);
  const [focusNonce, setFocusNonce] = useState(0);
  const open = opened && offered;
  const close = useCallback(() => setOpened(false), []);

  return useMemo((): PdfLinkProperties => {
    const page = chosen && pages ? pages[chosen.index] : undefined;
    const pressed = chosen?.pressed ?? null;
    const locked = pressed ? lockedOf(pressed) : false;
    const look = pressed ? lookOf(pressed) : null;
    const at = (chosen?.index ?? 0) + 1;

    const setLook = (next: LinkLook | null) => {
      if (!chosen || !page || !pressed) return;
      if (locked) return debugLog(`[pdf] link-locked-refused page=${at} change=restyled`);
      if (!change(chosen.index, PdfLinkChanges.restyle(page.name, pressed, next))) return;
      debugLog(`[pdf] link-restyled page=${at} look=${restyledOf(look, next)}`);
      track('Pdf', 'Changed', 'Link.Restyled');
    };
    const setLocked = (next: boolean) => {
      if (!chosen || !page || !pressed || next === locked) return;
      if (!change(chosen.index, PdfLinkChanges.lock(page.name, pressed, next))) return;
      debugLog(`[pdf] link-locked page=${at} locked=${next}`);
      track('Pdf', 'Changed', next ? 'Link.Locked' : 'Link.Unlocked');
    };

    const actions: OfficeActions = offered
      ? {
          [LINK_PROPERTIES]: {
            run: () => {
              if (opened) return setOpened(false);
              track('UI', 'Opened', 'PdfDocumentPanelLinkProperties');
              setOpened(true);
              setFocusNonce((n) => n + 1);
            },
            checked: open,
          },
          // Format > Lock reaches the selected link while one is; else it stays the marks'.
          ...(pressed && carried(pressed)
            ? { [LOCK_MARKS]: { run: () => setLocked(!locked), checked: locked } }
            : {}),
        }
      : {};

    return {
      open,
      close,
      focusNonce,
      link:
        pressed && pages
          ? {
              goesTo: goesToOf(pressed, pages, places),
              look,
              locked,
              restylable: !locked && carried(pressed),
              lockable: carried(pressed),
            }
          : null,
      setLook,
      setLocked,
      actions,
    };
  }, [chosen, pages, places, offered, opened, open, close, focusNonce, change]);
}
