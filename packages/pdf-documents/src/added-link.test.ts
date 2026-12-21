import { describe, expect, it } from 'vitest';
import { AddedLink } from './added-link';
import { AddedName } from './added-text-box';
import { PdfChange, PdfChangeset } from './pdf-change';
import { PdfLiveChanges } from './live-changes';
import { PDF_LINK_MAX_CHARS } from './limits';
import { PageName } from './page-name';

// live-editing-and-storage.md "The layout": An added link; objects.md "Links".
const PAGE = PageName.ofObject(4);

describe('AddedLink', () => {
  it('reads an entry to a page and one to an address', () => {
    expect(AddedLink.parse(AddedLink.of([10, 20, 110, 40], { page: PAGE }))).toEqual({
      rect: [10, 20, 110, 40],
      to: { page: PAGE },
    });
    expect(
      AddedLink.parse(AddedLink.of([10, 20, 110, 40], { address: 'https://example.com/' })),
    ).toEqual({ rect: [10, 20, 110, 40], to: { address: 'https://example.com/' } });
  });

  it('reads as no edit an entry malformed, of no area, past its limits or to an address never opened', () => {
    const good = { kind: 'link', rect: [10, 20, 110, 40], to: { page: PAGE } };
    expect(AddedLink.parse(good)).not.toBeNull();
    expect(AddedLink.parse({ ...good, kind: 'shape' })).toBeNull();
    expect(AddedLink.parse({ ...good, rect: [10, 20, 10, 40] })).toBeNull();
    expect(AddedLink.parse({ ...good, rect: [10, 40, 110, 20] })).toBeNull();
    expect(AddedLink.parse({ ...good, rect: [10, 20, 1e9, 40] })).toBeNull();
    expect(AddedLink.parse({ ...good, rect: [10, 20, 110] })).toBeNull();
    expect(AddedLink.parse({ ...good, to: { page: 'page 4' } })).toBeNull();
    expect(AddedLink.parse({ ...good, to: { page: PAGE, address: 'https://a.b/' } })).toBeNull();
    expect(AddedLink.parse({ ...good, to: { address: 'javascript:alert(1)' } })).toBeNull();
    expect(AddedLink.parse({ ...good, to: { address: 'file:///etc/passwd' } })).toBeNull();
    // An address is held as a reader opens it, never otherwise.
    expect(AddedLink.parse({ ...good, to: { address: 'https://EXAMPLE.com' } })).toBeNull();
    const long = `https://example.com/${'a'.repeat(PDF_LINK_MAX_CHARS)}`;
    expect(AddedLink.parse({ ...good, to: { address: long } })).toBeNull();
  });

  it('leads a press to the page’s top, or to the address', () => {
    expect(AddedLink.target({ page: PAGE }, [])).toEqual({
      kind: 'place',
      page: PAGE,
      x: null,
      y: null,
    });
    expect(AddedLink.target({ address: 'mailto:ada@example.com' }, [])).toEqual({
      kind: 'address',
      address: 'mailto:ada@example.com',
    });
  });

  // objects.md "Named places": an added link holds the place, never its name.
  it('leads a press to its place where it is listed, and nowhere where it was deleted', () => {
    const listed = [{ id: 'f:intro', name: 'Intro', page: PAGE, at: [1, 2] }] as const;
    expect(AddedLink.target({ place: 'f:intro' }, listed)).toEqual({
      kind: 'place',
      page: PAGE,
      x: 1,
      y: 2,
      place: 'f:intro',
    });
    expect(AddedLink.target({ place: 'f:gone' }, listed)).toEqual({ kind: 'place-deleted' });
  });

  it('reads an entry to a place by its id, and none to an id that is no place’s', () => {
    const good = { kind: 'link', rect: [10, 20, 110, 40], to: { place: 'n:abc' } };
    expect(AddedLink.parse(good)?.to).toEqual({ place: 'n:abc' });
    expect(AddedLink.parse({ ...good, to: { place: 'Intro' } })).toBeNull();
    expect(AddedLink.parse({ ...good, to: { place: 'f:' } })).toBeNull();
  });

  it('carries a file link’s page or address, and nothing else', () => {
    expect(
      AddedLink.toOfTarget({ kind: 'place', page: PAGE, x: 10, y: 20, place: 'f:intro' }),
    ).toEqual({ place: 'f:intro' });
    expect(AddedLink.toOfTarget({ kind: 'place-deleted' })).toBeNull();
    expect(AddedLink.toOfTarget({ kind: 'place', page: PAGE, x: 10, y: 20 })).toEqual({
      page: PAGE,
    });
    expect(AddedLink.toOfTarget({ kind: 'address', address: 'https://a.b/' })).toEqual({
      address: 'https://a.b/',
    });
    expect(AddedLink.toOfTarget({ kind: 'file', path: 'a.pdf' })).toBeNull();
    expect(AddedLink.toOfTarget({ kind: 'action', action: 'launch' })).toBeNull();
    expect(
      AddedLink.toOfTarget({ kind: 'refused', reason: 'link_scheme_refused', address: 'x:y' }),
    ).toBeNull();
  });

  it('draws a rectangle between two corners, held within the page, none under the narrowest side', () => {
    const page = [0, 0, 612, 792] as const;
    expect(AddedLink.drawn({ x: 200, y: 100 }, { x: 50, y: 300 }, page)).toEqual([
      50, 100, 200, 300,
    ]);
    expect(AddedLink.drawn({ x: 600, y: 780 }, { x: 700, y: 900 }, page)).toEqual([
      600, 780, 612, 792,
    ]);
    expect(AddedLink.drawn({ x: 10, y: 10 }, { x: 12, y: 300 }, page)).toBeNull();
  });

  // objects.md "Links": Linking text.
  it('makes a rectangle of each line selected, held on the page and grown to the narrowest side', () => {
    const page = [0, 0, 612, 792] as const;
    const quad = (left: number, bottom: number, right: number, top: number) =>
      [left, top, right, top, left, bottom, right, bottom] as const;
    expect(
      AddedLink.lines(
        [quad(72, 700, 216, 712), quad(72, 686, 100, 698), quad(300, 650, 302, 660)],
        page,
      ),
    ).toEqual([
      [72, 700, 216, 712],
      [72, 686, 100, 698],
      [299, 650, 303, 660],
    ]);
    // A line running past the page is held on it, grown inwards at its edge; one wholly off it is left out.
    expect(
      AddedLink.lines(
        [quad(600, 100, 640, 112), quad(700, 100, 760, 112), quad(10, 790, 50, 800)],
        page,
      ),
    ).toEqual([
      [600, 100, 612, 112],
      [10, 788, 50, 792],
    ]);
  });
});

describe('an added link in the live changes', () => {
  it('is added, retargeted and removed, each taken back, and never makes a bake a rewrite', () => {
    const doc = PdfLiveChanges.load();
    const name = AddedName.fresh();
    const added = PdfChangeset.apply(doc, [
      PdfChange.addLink(PAGE, name, AddedLink.of([10, 20, 110, 40], { page: PAGE })),
    ]);
    expect(added.ok).toBe(true);
    expect(PdfLiveChanges.addedLinks(doc)).toEqual([
      { page: PAGE, name, rect: [10, 20, 110, 40], to: { page: PAGE } },
    ]);
    expect(PdfLiveChanges.rewrites(doc)).toBe(false);
    expect(PdfLiveChanges.isEmpty(doc)).toBe(false);
    // Read as no other kind of edit.
    expect(PdfLiveChanges.textBoxEdits(doc)).toEqual([]);
    expect(PdfLiveChanges.addedShapes(doc)).toEqual([]);
    expect(PdfLiveChanges.addedPictures(doc)).toEqual([]);

    const retargeted = PdfChangeset.apply(doc, [
      PdfChange.retargetLink(PAGE, name, { address: 'https://example.com/' }),
    ]);
    expect(PdfLiveChanges.addedLinks(doc)[0]!.to).toEqual({ address: 'https://example.com/' });
    if (!retargeted.ok) throw new Error('refused');
    PdfChangeset.apply(doc, retargeted.back);
    expect(PdfLiveChanges.addedLinks(doc)[0]!.to).toEqual({ page: PAGE });

    // Moved: only its rectangle set, where it goes kept.
    PdfChangeset.apply(doc, [PdfChange.placeLink(PAGE, name, [20, 30, 120, 50])]);
    expect(PdfLiveChanges.addedLinks(doc)[0]).toMatchObject({
      rect: [20, 30, 120, 50],
      to: { page: PAGE },
    });

    PdfChangeset.apply(doc, [PdfChange.removeAddedObject(PAGE, name)]);
    expect(PdfLiveChanges.addedLinks(doc)).toEqual([]);
  });
});

describe('an added link’s look and lock', () => {
  const look = { line: '#336699', lineWidth: 'medium', lineStyle: 'underline' } as const;

  it('reads its look and its lock, and none where its look is malformed', () => {
    const entry = AddedLink.of([10, 20, 110, 40], { page: PAGE }, { look, locked: true });
    expect(entry).toMatchObject({ ...look, locked: true });
    expect(AddedLink.parse(entry)).toEqual({
      rect: [10, 20, 110, 40],
      to: { page: PAGE },
      look,
      locked: true,
    });
    // A look malformed is read as invisible; a lock other than true as unlocked; the link still stands.
    expect(AddedLink.parse({ ...entry, lineStyle: 'dotted', locked: 'yes' })).toEqual({
      rect: [10, 20, 110, 40],
      to: { page: PAGE },
    });
    expect(AddedLink.of([10, 20, 110, 40], { page: PAGE }, { look: null, locked: false })).toEqual({
      kind: 'link',
      rect: [10, 20, 110, 40],
      to: { page: PAGE },
    });
  });

  it('is restyled, made invisible and locked, each taken back; locked, it is not moved, retargeted or restyled', () => {
    const doc = PdfLiveChanges.load();
    const name = AddedName.fresh();
    PdfChangeset.apply(doc, [
      PdfChange.addLink(PAGE, name, AddedLink.of([10, 20, 110, 40], { page: PAGE })),
    ]);
    const restyled = PdfChangeset.apply(doc, [PdfChange.restyleLink(PAGE, name, look)]);
    expect(PdfLiveChanges.addedLinks(doc)[0]!.look).toEqual(look);
    if (!restyled.ok) throw new Error('refused');
    PdfChangeset.apply(doc, restyled.back);
    expect(PdfLiveChanges.addedLinks(doc)[0]!.look).toBeUndefined();

    PdfChangeset.apply(doc, [PdfChange.restyleLink(PAGE, name, look)]);
    PdfChangeset.apply(doc, [PdfChange.restyleLink(PAGE, name, null)]);
    expect(PdfLiveChanges.addedLinks(doc)[0]!.look).toBeUndefined();

    const locked = PdfChangeset.apply(doc, [PdfChange.lockLink(PAGE, name, true)]);
    expect(PdfLiveChanges.addedLinks(doc)[0]!.locked).toBe(true);
    for (const change of [
      PdfChange.placeLink(PAGE, name, [20, 30, 120, 50]),
      PdfChange.retargetLink(PAGE, name, { address: 'https://example.com/' }),
      PdfChange.restyleLink(PAGE, name, look),
    ]) {
      const made = PdfChangeset.apply(doc, [change]);
      expect(made.ok ? null : made.refusal).toBe('pdf_link_locked');
    }
    expect(PdfLiveChanges.addedLinks(doc)[0]).toMatchObject({ rect: [10, 20, 110, 40] });

    // Unlocked, by the lock alone, or by taking the lock back.
    if (!locked.ok) throw new Error('refused');
    PdfChangeset.apply(doc, locked.back);
    expect(PdfLiveChanges.addedLinks(doc)[0]!.locked).toBeUndefined();
    PdfChangeset.apply(doc, [PdfChange.lockLink(PAGE, name, true)]);
    PdfChangeset.apply(doc, [PdfChange.lockLink(PAGE, name, false)]);
    expect(PdfChangeset.apply(doc, [PdfChange.restyleLink(PAGE, name, look)]).ok).toBe(true);

    // Remove all links deletes a locked link too (objects.md "Links": Locked).
    PdfChangeset.apply(doc, [PdfChange.lockLink(PAGE, name, true)]);
    expect(PdfChangeset.apply(doc, [PdfChange.removeAddedObject(PAGE, name)]).ok).toBe(true);
  });
});
