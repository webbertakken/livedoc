import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { PdfCertifiedChanges } from './certified-changes';
import { PdfLiveChanges } from './live-changes';
import { PdfChange, PdfChangeset } from './pdf-change';
import { PDF_MAX_COORDINATE, PDF_PLACE_NAME_MAX } from './limits';
import { NamedPlace, PlaceId, type FilePlace, type PlaceEntry } from './named-place';
import { PageName } from './page-name';

// objects.md "Named places"; live-editing-and-storage.md "The layout": A named place.
const ONE = PageName.ofObject(3);
const TWO = PageName.ofObject(4);
const ADDED = 'n:0f6c2a3e-1111-4c4c-9a9a-000000000001' as const;
const OTHER = 'n:0f6c2a3e-1111-4c4c-9a9a-000000000002' as const;

const filePlaces: readonly FilePlace[] = [
  { name: 'intro', page: ONE, x: 72, y: 720 },
  { name: 'appendix', page: TWO, x: null, y: null },
];

describe('PlaceId', () => {
  it('names a place of the file by its name in the file, and an added one freshly', () => {
    expect(PlaceId.ofFile('intro')).toBe('f:intro');
    expect(PlaceId.fresh()).toMatch(/^n:[0-9a-f-]{36}$/);
    expect(PlaceId.fresh()).not.toBe(PlaceId.fresh());
  });

  it('reads an id of either kind, and nothing else', () => {
    expect(PlaceId.parse('f:intro')).toBe('f:intro');
    expect(PlaceId.parse(ADDED)).toBe(ADDED);
    expect(PlaceId.parse('f:')).toBeNull();
    expect(PlaceId.parse('n:')).toBeNull();
    expect(PlaceId.parse('n:has space')).toBeNull();
    expect(PlaceId.parse(`f:${'a'.repeat(PDF_PLACE_NAME_MAX + 1)}`)).toBeNull();
    expect(PlaceId.parse('x:intro')).toBeNull();
    expect(PlaceId.parse(3)).toBeNull();
  });

  it('says whether a place is the file’s own', () => {
    expect(PlaceId.isFile('f:intro')).toBe(true);
    expect(PlaceId.isFile(ADDED)).toBe(false);
    expect(PlaceId.fileName('f:intro')).toBe('intro');
    expect(PlaceId.fileName(ADDED)).toBeNull();
  });
});

describe('NamedPlace.parse', () => {
  it('reads an added place, with its point or none', () => {
    expect(NamedPlace.parse(ADDED, { name: 'Start', page: ONE, at: [10, 20] })).toEqual({
      kind: 'added',
      name: 'Start',
      page: ONE,
      at: [10, 20],
    });
    expect(NamedPlace.parse(ADDED, { name: 'Start', page: ONE, at: null })).toEqual({
      kind: 'added',
      name: 'Start',
      page: ONE,
      at: null,
    });
  });

  it('reads a place of the file renamed', () => {
    expect(NamedPlace.parse('f:intro', { name: 'Introduction' })).toEqual({
      kind: 'renamed',
      name: 'Introduction',
    });
  });

  // live-editing-and-storage.md: a name empty, past the limit, a page not named, a point out of range, or malformed.
  it('reads as no edit an entry empty, too long, on no page, out of range or malformed', () => {
    const good = { name: 'Start', page: ONE, at: [10, 20] };
    expect(NamedPlace.parse(ADDED, { ...good, name: '' })).toBeNull();
    expect(NamedPlace.parse(ADDED, { ...good, name: '   ' })).toBeNull();
    expect(
      NamedPlace.parse(ADDED, { ...good, name: 'a'.repeat(PDF_PLACE_NAME_MAX + 1) }),
    ).toBeNull();
    expect(NamedPlace.parse(ADDED, { ...good, page: 'page one' })).toBeNull();
    expect(NamedPlace.parse(ADDED, { ...good, at: [10] })).toBeNull();
    expect(NamedPlace.parse(ADDED, { ...good, at: [10, PDF_MAX_COORDINATE + 1] })).toBeNull();
    expect(NamedPlace.parse(ADDED, { ...good, at: [10, Number.NaN] })).toBeNull();
    expect(NamedPlace.parse(ADDED, { ...good, extra: 1 })).toBeNull();
    expect(NamedPlace.parse(ADDED, { name: 'Start' })).toBeNull();
    expect(NamedPlace.parse('f:intro', { name: 'Intro', page: ONE, at: null })).toBeNull();
    expect(NamedPlace.parse('f:intro', { name: '' })).toBeNull();
    expect(NamedPlace.parse('f:intro', 'Intro')).toBeNull();
    expect(NamedPlace.parse('bad', { name: 'Intro' })).toBeNull();
  });
});

describe('NamedPlace.list', () => {
  const entries = (...pairs: [PlaceId, PlaceEntry][]) => new Map(pairs);

  it('lists the file’s places by page, then by name', () => {
    expect(NamedPlace.list(filePlaces, entries(), new Set(), [ONE, TWO])).toEqual([
      { id: 'f:intro', name: 'intro', page: ONE, at: [72, 720] },
      { id: 'f:appendix', name: 'appendix', page: TWO, at: null },
    ]);
  });

  it('lists a renamed place under its new name alone, an added one, and leaves a deleted one out', () => {
    const listed = NamedPlace.list(
      filePlaces,
      entries(
        ['f:intro', { kind: 'renamed', name: 'Introduction' }],
        [ADDED, { kind: 'added', name: 'Before', page: ONE, at: [0, 0] }],
      ),
      new Set(['f:appendix']),
      [ONE, TWO],
    );
    expect(listed.map((place) => [place.id, place.name])).toEqual([
      [ADDED, 'Before'],
      ['f:intro', 'Introduction'],
    ]);
  });

  it('lists a point given only in part as none', () => {
    const [place] = NamedPlace.list(
      [{ name: 'half', page: ONE, x: 72, y: null }],
      entries(),
      new Set(),
      [ONE],
    );
    expect(place!.at).toBeNull();
  });

  it('leaves out a place on a page the document no longer holds, and a rename of a place not in the file', () => {
    const listed = NamedPlace.list(
      filePlaces,
      entries(
        ['f:gone', { kind: 'renamed', name: 'Gone' }],
        [ADDED, { kind: 'added', name: 'Lost', page: PageName.ofObject(99), at: null }],
      ),
      new Set(),
      [ONE],
    );
    expect(listed.map((place) => place.id)).toEqual(['f:intro']);
  });

  it('sorts names on one page as the reader compares text, and lists two with one name both', () => {
    const listed = NamedPlace.list(
      [],
      entries(
        [OTHER, { kind: 'added', name: 'b', page: ONE, at: null }],
        [ADDED, { kind: 'added', name: 'B', page: ONE, at: null }],
        ['n:third', { kind: 'added', name: 'a', page: ONE, at: null }],
        ['n:fourth', { kind: 'added', name: 'b', page: ONE, at: null }],
      ),
      new Set(),
      [ONE],
    );
    expect(listed.map((place) => place.name)).toEqual(['a', 'b', 'b', 'B']);
  });
});

describe('NamedPlace.named', () => {
  const listed = NamedPlace.list(filePlaces, new Map(), new Set(), [ONE, TWO]);

  it('takes a name trimmed', () => {
    expect(NamedPlace.named('  Start  ', listed, null)).toEqual({ ok: true, name: 'Start' });
  });

  // objects.md "Named places": Rename; "Errors".
  it('refuses a name empty, too long, or another place’s already', () => {
    expect(NamedPlace.named('  ', listed, null)).toEqual({ ok: false, reason: 'empty' });
    expect(NamedPlace.named('a'.repeat(PDF_PLACE_NAME_MAX + 1), listed, null)).toEqual({
      ok: false,
      reason: 'long',
    });
    expect(NamedPlace.named('appendix', listed, 'f:intro')).toEqual({ ok: false, reason: 'taken' });
  });

  it('keeps a place’s own name, and takes one that differs only in case', () => {
    expect(NamedPlace.named('intro', listed, 'f:intro')).toEqual({ ok: true, name: 'intro' });
    expect(NamedPlace.named('Appendix', listed, 'f:intro')).toEqual({ ok: true, name: 'Appendix' });
  });

  it('says the error a refusal shows', () => {
    expect(NamedPlace.problem('empty')).toBe('Give the place a name.');
    expect(NamedPlace.problem('long')).toBe('Use a shorter name (127 characters at most).');
    expect(NamedPlace.problem('taken')).toBe('Another place has this name.');
  });
});

describe('NamedPlace.fresh', () => {
  it('names a new place "Place <n>", the lowest n no place has', () => {
    const named = (...names: string[]) =>
      names.map((name, at) => ({ id: `n:${at}` as PlaceId, name, page: ONE, at: null }));
    expect(NamedPlace.freshName([])).toBe('Place 1');
    expect(NamedPlace.freshName(named('Place 1', 'Place 3'))).toBe('Place 2');
    expect(NamedPlace.freshName(named('Place 2'))).toBe('Place 1');
  });
});

describe('NamedPlace.target', () => {
  const listed = NamedPlace.list(
    filePlaces,
    new Map<PlaceId, PlaceEntry>([
      [ADDED, { kind: 'added', name: 'Start', page: TWO, at: [5, 6] }],
    ]),
    new Set(),
    [ONE, TWO],
  );

  it('goes to a place listed, at its page and point', () => {
    expect(NamedPlace.target(ADDED, listed)).toEqual({
      kind: 'place',
      page: TWO,
      x: 5,
      y: 6,
      place: ADDED,
    });
    expect(NamedPlace.target('f:appendix', listed)).toEqual({
      kind: 'place',
      page: TWO,
      x: null,
      y: null,
      place: 'f:appendix',
    });
  });

  // objects.md "Named places": A link whose place was deleted goes nowhere and says so.
  it('goes nowhere where the place is no longer listed', () => {
    expect(NamedPlace.target('f:gone', listed)).toEqual({ kind: 'place-deleted' });
  });

  it('resolves a link of the file naming a place, and leaves every other target as it is', () => {
    expect(
      NamedPlace.resolve({ kind: 'place', page: ONE, x: 1, y: 2, place: 'f:intro' }, listed),
    ).toEqual({ kind: 'place', page: ONE, x: 72, y: 720, place: 'f:intro' });
    expect(
      NamedPlace.resolve({ kind: 'place', page: ONE, x: 1, y: 2, place: 'f:gone' }, listed),
    ).toEqual({ kind: 'place-deleted' });
    const plain = { kind: 'place', page: ONE, x: 1, y: 2 } as const;
    expect(NamedPlace.resolve(plain, listed)).toBe(plain);
    expect(NamedPlace.resolve(null, listed)).toBeNull();
  });

  it('finds a listed place by its id', () => {
    expect(NamedPlace.find(listed, 'f:intro')?.name).toBe('intro');
    expect(NamedPlace.find(listed, 'f:gone')).toBeNull();
  });
});

describe('named places in the live changes', () => {
  const at = [10, 20] as const;

  it('adds, renames and deletes an added place, each one step taken back', () => {
    const doc = PdfLiveChanges.load();
    const added = PdfChangeset.apply(doc, [
      PdfChange.addPlace(ADDED, { name: 'Start', page: ONE, at }),
    ]);
    if (!added.ok) throw new Error('refused');
    expect(PdfLiveChanges.placeEntries(doc)).toEqual(
      new Map([[ADDED, { kind: 'added', name: 'Start', page: ONE, at: [10, 20] }]]),
    );
    const renamed = PdfChangeset.apply(doc, [PdfChange.renamePlace(ADDED, 'Begin')]);
    if (!renamed.ok) throw new Error('refused');
    expect(PdfLiveChanges.placeEntries(doc).get(ADDED)).toMatchObject({ name: 'Begin' });
    PdfChangeset.apply(doc, renamed.back);
    expect(PdfLiveChanges.placeEntries(doc).get(ADDED)).toMatchObject({ name: 'Start' });
    const removed = PdfChangeset.apply(doc, [PdfChange.removePlace(ADDED)]);
    if (!removed.ok) throw new Error('refused');
    expect(PdfLiveChanges.placeEntries(doc).size).toBe(0);
    PdfChangeset.apply(doc, removed.back);
    expect(PdfLiveChanges.placeEntries(doc).get(ADDED)).toMatchObject({ name: 'Start' });
    PdfChangeset.apply(doc, added.back);
    expect(PdfLiveChanges.isEmpty(doc)).toBe(true);
  });

  it('renames a place of the file under its id, and deletes it as the file’s own, each taken back', () => {
    const doc = PdfLiveChanges.load();
    const renamed = PdfChangeset.apply(doc, [PdfChange.renamePlace('f:intro', 'Introduction')]);
    if (!renamed.ok) throw new Error('refused');
    expect(PdfLiveChanges.placeEntries(doc).get('f:intro')).toEqual({
      kind: 'renamed',
      name: 'Introduction',
    });
    const again = PdfChangeset.apply(doc, [PdfChange.renamePlace('f:intro', 'Opening')]);
    if (!again.ok) throw new Error('refused');
    PdfChangeset.apply(doc, again.back);
    expect(PdfLiveChanges.placeEntries(doc).get('f:intro')).toMatchObject({ name: 'Introduction' });
    PdfChangeset.apply(doc, renamed.back);
    expect(PdfLiveChanges.placeEntries(doc).has('f:intro')).toBe(false);

    const removed = PdfChangeset.apply(doc, [PdfChange.removePlace('f:intro')]);
    if (!removed.ok) throw new Error('refused');
    expect(PdfLiveChanges.removed(doc).get('f:intro')).toBe('place');
    PdfChangeset.apply(doc, removed.back);
    expect(PdfLiveChanges.removed(doc).size).toBe(0);
  });

  it('never makes a bake a rewrite', () => {
    const doc = PdfLiveChanges.load();
    PdfChangeset.apply(doc, [
      PdfChange.addPlace(ADDED, { name: 'Start', page: ONE, at: null }),
      PdfChange.removePlace('f:intro'),
    ]);
    expect(PdfLiveChanges.rewrites(doc)).toBe(false);
    expect(PdfLiveChanges.isEmpty(doc)).toBe(false);
  });

  it('reads as no edit an entry that is no place', () => {
    const doc = PdfLiveChanges.load();
    doc.getMap<unknown>('places').set('not-an-id', new Y.Map(Object.entries({ name: 'x' })));
    PdfChangeset.apply(doc, [PdfChange.addPlace(ADDED, { name: 'Start', page: ONE, at: null })]);
    expect([...PdfLiveChanges.placeEntries(doc).keys()]).toEqual([ADDED]);
  });

  // signing.md "Certified files": a place is the document's structure, refused by every certification.
  it('is refused where the file is certified', () => {
    const doc = PdfLiveChanges.load();
    PdfCertifiedChanges.hold(doc, 'fields-and-marks');
    const refused = PdfChangeset.apply(doc, [PdfChange.removePlace('f:intro')]);
    expect(refused).toMatchObject({ ok: false, refusal: 'pdf_certified' });
    expect(
      PdfChangeset.apply(doc, [PdfChange.addPlace(ADDED, { name: 'S', page: ONE, at: null })]),
    ).toMatchObject({ ok: false, refusal: 'pdf_certified' });
  });
});
