import { describe, expect, it } from 'vitest';
import { PageName, PDF_LINK_MAX_CHARS, type NamedPlace } from '@livedoc/pdf-documents';
import {
  PDF_LINK_GROUPS,
  PDF_LINK_PAGES_MAX,
  PDF_LINK_TYPES,
  PDF_PLACE_UNKNOWN,
  PDF_LINK_REFUSED,
  PDF_LINK_TOO_LONG,
  pdfLinkApplied,
  pdfLinkHref,
  pdfLinkKind,
  pdfLinkOffers,
  pdfTargetHref,
} from './pdf-link-editing';

// objects.md "Links": The Link tool.
const ORIGIN = 'https://docs.nu';
const PAGES = Array.from({ length: 12 }, (_, at) => ({
  name: PageName.ofObject(10 + at),
  label: at === 0 ? 'i' : null,
}));
const DOCUMENTS = [
  { id: 'a1', name: 'Quarterly plan', savedAt: 2 },
  { id: 'b2', name: 'Plan of the garden', savedAt: 5 },
];

describe('pdfLinkOffers', () => {
  it('offers nothing before a word is typed', () => {
    expect(pdfLinkOffers('', PAGES, DOCUMENTS, ORIGIN, [])).toEqual([]);
  });

  it('offers the pages whose number or label the word starts, with or without “page”', () => {
    expect(pdfLinkOffers('1', PAGES, [], ORIGIN, []).map((offer) => offer.label)).toEqual([
      'Page i',
      'Page 10',
      'Page 11',
      'Page 12',
    ]);
    expect(pdfLinkOffers('page 3', PAGES, [], ORIGIN, [])).toEqual([
      { group: 'pages', key: `p:${PAGES[2]!.name}`, label: 'Page 3', value: '#page=3' },
    ]);
    expect(pdfLinkOffers('I', PAGES, [], ORIGIN, []).map((offer) => offer.value)).toEqual([
      '#page=1',
    ]);
  });

  it('offers the person’s documents by name, newest first, as their addresses', () => {
    expect(pdfLinkOffers('plan', PAGES, DOCUMENTS, ORIGIN, [])).toEqual([
      {
        group: 'documents',
        key: 'd:b2',
        label: 'Plan of the garden',
        value: 'https://docs.nu/document/b2',
      },
      {
        group: 'documents',
        key: 'd:a1',
        label: 'Quarterly plan',
        value: 'https://docs.nu/document/a1',
      },
    ]);
  });
});

describe('pdfLinkHref', () => {
  it('holds a page as its number, an address as it is, and a page gone as nothing', () => {
    expect(pdfLinkHref({ page: PAGES[4]!.name }, PAGES, [])).toBe('#page=5');
    expect(pdfLinkHref({ address: 'https://example.com/' }, PAGES, [])).toBe(
      'https://example.com/',
    );
    expect(pdfLinkHref({ page: PageName.ofObject(999) }, PAGES, [])).toBe('');
  });
});

describe('pdfTargetHref', () => {
  it('holds a file’s link to a file, an action or an address refused as nothing to keep', () => {
    expect(pdfTargetHref({ kind: 'file', path: 'a.pdf' }, PAGES, [])).toBe('');
    expect(pdfTargetHref({ kind: 'action', action: 'launch' }, PAGES, [])).toBe('');
    expect(
      pdfTargetHref({ kind: 'refused', reason: 'link_scheme_refused', address: 'x:y' }, PAGES, []),
    ).toBe('');
    expect(pdfTargetHref({ kind: 'place', page: PAGES[2]!.name, x: 1, y: 2 }, PAGES, [])).toBe(
      '#page=3',
    );
  });
});

describe('pdfLinkApplied', () => {
  it('makes a page of a page’s text, and refuses a page the document lacks', () => {
    expect(pdfLinkApplied('#page=2', PAGES, [])).toEqual({
      kind: 'to',
      to: { page: PAGES[1]!.name },
    });
    expect(pdfLinkApplied('#page=40', PAGES, [])).toMatchObject({ kind: 'refused' });
  });

  it('makes an address as a reader opens it, a bare domain https and a bare email mailto', () => {
    expect(pdfLinkApplied('example.com/a b', PAGES, [])).toMatchObject({ kind: 'refused' });
    expect(pdfLinkApplied('example.com', PAGES, [])).toEqual({
      kind: 'to',
      to: { address: 'https://example.com/' },
    });
    expect(pdfLinkApplied('ada@example.com', PAGES, [])).toEqual({
      kind: 'to',
      to: { address: 'mailto:ada@example.com' },
    });
    expect(pdfLinkApplied('https://docs.nu/document/a1', PAGES, [])).toEqual({
      kind: 'to',
      to: { address: 'https://docs.nu/document/a1' },
    });
  });

  it('removes the link where Link is empty', () => {
    expect(pdfLinkApplied('  ', PAGES, [])).toEqual({ kind: 'none' });
  });

  it('refuses an address a reader never opens, or one too long, saying why', () => {
    expect(pdfLinkApplied('javascript:alert(1)', PAGES, [])).toEqual({
      kind: 'refused',
      reason: 'scheme',
      problem: PDF_LINK_REFUSED,
    });
    expect(pdfLinkApplied('ftp://example.com/', PAGES, [])).toMatchObject({ reason: 'scheme' });
    expect(
      pdfLinkApplied(`https://example.com/${'a'.repeat(PDF_LINK_MAX_CHARS)}`, PAGES, []),
    ).toEqual({
      kind: 'refused',
      reason: 'length',
      problem: PDF_LINK_TOO_LONG,
    });
  });
});

describe('pdfLinkKind', () => {
  it('names a page, a LiveDoc document of this origin, and any other address', () => {
    expect(pdfLinkKind({ page: PAGES[0]!.name }, ORIGIN)).toBe('page');
    expect(pdfLinkKind({ address: 'https://docs.nu/document/a1' }, ORIGIN)).toBe('document');
    expect(pdfLinkKind({ address: 'https://example.com/' }, ORIGIN)).toBe('address');
  });
});

// objects.md "Named places": A link to a named place.
describe('links to a named place', () => {
  const PLACES: NamedPlace[] = [
    { id: 'f:intro', name: 'Intro', page: PAGES[0]!.name, at: null },
    { id: 'n:a', name: 'Index', page: PAGES[1]!.name, at: [1, 2] },
    ...Array.from({ length: 10 }, (_, at) => ({
      id: `n:i${at}` as const,
      name: `item ${at}`,
      page: PAGES[2]!.name,
      at: null,
    })),
  ];

  it('offers the places whose name starts with what is typed, after the pages, at most 8', () => {
    const offers = pdfLinkOffers('in', PAGES, [], ORIGIN, PLACES);
    expect(offers).toEqual([
      { group: 'places', key: 'l:f:intro', label: 'Intro', value: '#nameddest=Intro' },
      { group: 'places', key: 'l:n:a', label: 'Index', value: '#nameddest=Index' },
    ]);
    expect(pdfLinkOffers('item', PAGES, [], ORIGIN, PLACES)).toHaveLength(PDF_LINK_PAGES_MAX);
    expect(pdfLinkOffers('', PAGES, [], ORIGIN, PLACES)).toEqual([]);
    expect(PDF_LINK_GROUPS.map(([id]) => id)).toEqual(['pages', 'places', 'documents']);
  });

  it('holds a link to a place as its name, and one whose place was deleted as nothing', () => {
    expect(pdfLinkHref({ place: 'n:a' }, PAGES, PLACES)).toBe('#nameddest=Index');
    expect(pdfLinkHref({ place: 'n:gone' }, PAGES, PLACES)).toBe('');
    expect(
      pdfTargetHref(
        { kind: 'place', page: PAGES[0]!.name, x: 1, y: 2, place: 'f:intro' },
        PAGES,
        PLACES,
      ),
    ).toBe('#nameddest=Intro');
    expect(pdfTargetHref({ kind: 'place-deleted' }, PAGES, PLACES)).toBe('');
  });

  it('makes a place of its name, the place held by its id, and refuses a name no place has', () => {
    expect(pdfLinkApplied('#nameddest=Index', PAGES, PLACES)).toEqual({
      kind: 'to',
      to: { place: 'n:a' },
    });
    expect(pdfLinkApplied('#nameddest=Intro%20', PAGES, PLACES)).toMatchObject({ kind: 'refused' });
    expect(pdfLinkApplied('#nameddest=item%201', PAGES, PLACES)).toEqual({
      kind: 'to',
      to: { place: 'n:i1' },
    });
    expect(pdfLinkApplied('#nameddest=Nowhere', PAGES, PLACES)).toEqual({
      kind: 'refused',
      reason: 'place',
      problem: PDF_PLACE_UNKNOWN,
    });
  });

  it('names a link to a place by its kind', () => {
    expect(pdfLinkKind({ place: 'n:a' }, ORIGIN)).toBe('place');
    expect(PDF_LINK_TYPES.place).toBe('Place');
  });
});
