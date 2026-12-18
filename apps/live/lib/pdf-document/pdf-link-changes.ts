// What each change to a link writes (docs/specs/035-pdf-documents/objects.md "Links"): a link LiveDoc added is changed
// in its entry; a link of the file is deleted from the file and one LiveDoc added put in its place, its rectangle,
// where it goes, its look and its lock carried over, its pressed look not. Pure.
import {
  AddedLink,
  AddedName,
  PdfChange,
  type AddedLinkTo,
  type LinkLook,
  type ObjectBounds,
  type PageLink,
  type PageName,
} from '@livedoc/pdf-documents';
import type { PdfAddedLink } from './usePdfLinkEdits';

/** A link pressed with the Link tool: one LiveDoc added, by its name, or one of the file's own, by its id. */
export type PdfLinkPressed =
  | { readonly kind: 'added'; readonly link: PdfAddedLink }
  | { readonly kind: 'file'; readonly link: PageLink & { readonly id: string } };

/** What a change to a link writes, and the key the link is known by after: a new name where it became one added. */
export type PdfLinkChanged = { readonly changes: readonly PdfChange[]; readonly key: string };

/** A pressed link's key: an added link's name, a file link's id. */
export const keyOf = (pressed: PdfLinkPressed): string =>
  pressed.kind === 'added' ? pressed.link.name : pressed.link.id;

/** A pressed link's look; null where invisible. */
export const lookOf = (pressed: PdfLinkPressed): LinkLook | null =>
  pressed.kind === 'added' ? (pressed.link.look ?? null) : pressed.link.look;

/** Whether a pressed link is locked. */
export const lockedOf = (pressed: PdfLinkPressed): boolean =>
  pressed.kind === 'added' ? pressed.link.locked === true : pressed.link.locked;

/** Whether a link may be carried into one LiveDoc added: one added is; one of the file's, where it goes as one may. */
export const carried = (pressed: PdfLinkPressed): boolean =>
  pressed.kind === 'added' || AddedLink.toOfTarget(pressed.link.target) !== null;

type Carried = { rect?: ObjectBounds; to?: AddedLinkTo; look?: LinkLook | null; locked?: boolean };

/**
 * A link of the file made one LiveDoc added with what changes in `with`, the rest carried; null where where it goes is
 * a file, an action or an address never opened and nothing gives it another.
 */
function asAdded(
  page: PageName,
  link: PageLink & { readonly id: string },
  given: Carried,
): PdfLinkChanged | null {
  const to = given.to ?? AddedLink.toOfTarget(link.target);
  if (!to) return null;
  const name = AddedName.fresh();
  const entry = AddedLink.of(given.rect ?? link.rect, to, {
    look: given.look === undefined ? link.look : given.look,
    locked: given.locked ?? link.locked,
  });
  return {
    changes: [PdfChange.removeFromFile(link.id, 'link'), PdfChange.addLink(page, name, entry)],
    key: name,
  };
}

/** One added changed in its entry, or one of the file's carried with the change. */
const changed = (
  page: PageName,
  pressed: PdfLinkPressed,
  own: (name: AddedName) => PdfChange,
  given: Carried,
): PdfLinkChanged | null =>
  pressed.kind === 'added'
    ? { changes: [own(pressed.link.name)], key: pressed.link.name }
    : asAdded(page, pressed.link, given);

export const PdfLinkChanges = {
  /** A pressed link removed: one added, its entry gone; one of the file's, deleted from the file. */
  removal: (page: PageName, pressed: PdfLinkPressed): PdfChange =>
    pressed.kind === 'added'
      ? PdfChange.removeAddedObject(page, pressed.link.name)
      : PdfChange.removeFromFile(pressed.link.id, 'link'),

  /** A pressed link sent elsewhere. */
  retarget: (page: PageName, pressed: PdfLinkPressed, to: AddedLinkTo): PdfLinkChanged | null =>
    changed(page, pressed, (name) => PdfChange.retargetLink(page, name, to), { to }),

  /** A pressed link moved or resized to `rect`. */
  place: (page: PageName, pressed: PdfLinkPressed, rect: ObjectBounds): PdfLinkChanged | null =>
    changed(page, pressed, (name) => PdfChange.placeLink(page, name, rect), { rect }),

  /** A pressed link given a look, or made invisible with null. */
  restyle: (
    page: PageName,
    pressed: PdfLinkPressed,
    look: LinkLook | null,
  ): PdfLinkChanged | null =>
    changed(page, pressed, (name) => PdfChange.restyleLink(page, name, look), { look }),

  /** A pressed link locked or unlocked. */
  lock: (page: PageName, pressed: PdfLinkPressed, locked: boolean): PdfLinkChanged | null =>
    changed(page, pressed, (name) => PdfChange.lockLink(page, name, locked), { locked }),
} as const;
