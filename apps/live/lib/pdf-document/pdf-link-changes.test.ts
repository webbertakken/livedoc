import { describe, expect, it } from 'vitest';
import {
  AddedLink,
  AddedName,
  PageName,
  PdfChangeset,
  PdfLiveChanges,
  type PageLink,
} from '@livedoc/pdf-documents';
import {
  carried,
  keyOf,
  lockedOf,
  lookOf,
  PdfLinkChanges,
  type PdfLinkPressed,
} from './pdf-link-changes';

// objects.md "Links": a link of the file changed, Moving and resizing, Locked, Look.
const PAGE = PageName.ofObject(4);
const LOOK = { line: '#336699', lineWidth: 'medium', lineStyle: 'dashed' } as const;
const FILE = {
  id: 'o:7',
  rect: [72, 600, 216, 618],
  target: { kind: 'address', address: 'https://example.com/' },
  look: LOOK,
  locked: false,
  drawn: false,
} satisfies PageLink & { id: string };
const fileLink = (link: Partial<PageLink> = {}): PdfLinkPressed => ({
  kind: 'file',
  link: { ...FILE, ...link, id: FILE.id },
});
const added = (): PdfLinkPressed => {
  const name = AddedName.fresh();
  return {
    kind: 'added',
    link: {
      name,
      rect: [10, 20, 110, 40],
      to: { page: PAGE },
      target: AddedLink.target({ page: PAGE }, []),
      look: LOOK,
    },
  };
};

/** The links the changes leave, as the live changes read them. */
const linksAfter = (changed: ReturnType<typeof PdfLinkChanges.restyle>) => {
  const doc = PdfLiveChanges.load();
  if (!changed) throw new Error('nothing changed');
  PdfChangeset.apply(doc, changed.changes);
  return { added: PdfLiveChanges.addedLinks(doc), removed: PdfLiveChanges.removed(doc) };
};

describe('PdfLinkChanges', () => {
  it('reads a pressed link’s key, look and lock', () => {
    const own = added();
    expect(keyOf(own)).toBe(own.kind === 'added' ? own.link.name : '');
    expect(keyOf(fileLink())).toBe('o:7');
    expect(lookOf(own)).toEqual(LOOK);
    expect(lookOf(fileLink({ look: null }))).toBeNull();
    expect(lockedOf(own)).toBe(false);
    expect(lockedOf(fileLink({ locked: true }))).toBe(true);
  });

  it('changes an added link in its entry, under its own name', () => {
    const own = added();
    const restyled = PdfLinkChanges.restyle(PAGE, own, null);
    expect(restyled?.key).toBe(keyOf(own));
    expect(restyled?.changes).toHaveLength(1);
  });

  it('carries a file link’s look and lock into the one added in its place, its pressed look left', () => {
    const { added: moved, removed } = linksAfter(
      PdfLinkChanges.place(PAGE, fileLink({ locked: true }), [0, 0, 50, 20]),
    );
    expect(removed.get('o:7')).toBe('link');
    expect(moved).toEqual([
      expect.objectContaining({
        rect: [0, 0, 50, 20],
        to: { address: 'https://example.com/' },
        look: LOOK,
        locked: true,
      }),
    ]);
    const retargeted = linksAfter(PdfLinkChanges.retarget(PAGE, fileLink(), { page: PAGE }));
    expect(retargeted.added[0]).toMatchObject({ rect: FILE.rect, to: { page: PAGE }, look: LOOK });
  });

  it('restyles and locks a file link as one added, the change over what it carries', () => {
    const invisible = linksAfter(PdfLinkChanges.restyle(PAGE, fileLink(), null)).added[0]!;
    expect(invisible.look).toBeUndefined();
    const locked = linksAfter(PdfLinkChanges.lock(PAGE, fileLink(), true)).added[0]!;
    expect(locked).toMatchObject({ look: LOOK, locked: true });
    const unlocked = linksAfter(PdfLinkChanges.lock(PAGE, fileLink({ locked: true }), false));
    expect(unlocked.added[0]!.locked).toBeUndefined();
  });

  it('carries no file link that goes to a file or an action, but retargets it', () => {
    const toFile = fileLink({ target: { kind: 'file', path: 'a.pdf' } });
    expect(carried(toFile)).toBe(false);
    expect(carried(added())).toBe(true);
    expect(PdfLinkChanges.restyle(PAGE, toFile, LOOK)).toBeNull();
    expect(PdfLinkChanges.place(PAGE, toFile, [0, 0, 50, 20])).toBeNull();
    expect(PdfLinkChanges.retarget(PAGE, toFile, { page: PAGE })).not.toBeNull();
  });

  it('removes an added link’s entry, and deletes a file link from the file', () => {
    expect(PdfLinkChanges.removal(PAGE, fileLink())).toMatchObject({ root: 'removed', id: 'o:7' });
    expect(PdfLinkChanges.removal(PAGE, added())).toMatchObject({ root: 'objects', remove: true });
  });
});
