import { describe, expect, it } from 'vitest';
import {
  AddedName,
  PageName,
  PdfChange,
  PdfChangeset,
  PdfLiveChanges,
  PlaceId,
  type AddedLinkTo,
} from '@livedoc/pdf-documents';
import { pdfPagesPointing, pdfPagesPointingSentence } from './pdf-pages-pointing';

// docs/specs/035-pdf-documents/organising-pages.md "Deleting, extracting and replacing": the bookmarks counted are the
// file's; the links are those on the pages that stay, the file's not deleted here and those added here, that lead to
// a deleted page or to a named place on one.

const [one, two, three] = [3, 5, 8].map(PageName.ofObject) as [PageName, PageName, PageName];
const PLACE = PlaceId.ofFile('appendix');

function withLinks(...links: [PageName, AddedLinkTo][]) {
  const doc = PdfLiveChanges.load();
  const changes = links.map(([page, to]) =>
    PdfChange.addLink(page, AddedName.fresh(), { kind: 'link', rect: [0, 0, 10, 10], to }),
  );
  if (!PdfChangeset.apply(doc, changes).ok) throw new Error('the links were refused');
  return doc;
}

describe('pdfPagesPointing', () => {
  it('counts the file’s bookmarks and links, less its links deleted here', () => {
    const doc = PdfLiveChanges.load();
    PdfChangeset.apply(doc, [PdfChange.removeFromFile('o:9', 'link')]);
    const read = {
      bookmarks: 2,
      links: [
        { page: one, id: 'o:9' },
        { page: three, id: 'o:12' },
        { page: three, id: null },
      ],
    };
    expect(pdfPagesPointing(read, doc, [two], [])).toEqual({ bookmarks: 2, links: 2 });
  });

  it('counts the links added here to the pages or to a place on one, never one on the pages', () => {
    const doc = withLinks(
      [one, { page: two }],
      [three, { place: PLACE }],
      [two, { page: two }],
      [one, { page: three }],
      [one, { address: 'https://example.com' }],
      [one, { place: PlaceId.ofFile('nowhere') }],
    );
    const places = [{ id: PLACE, page: two }];
    expect(pdfPagesPointing({ bookmarks: 0, links: [] }, doc, [two], places)).toEqual({
      bookmarks: 0,
      links: 2,
    });
  });
});

describe('pdfPagesPointingSentence', () => {
  it('says what points to the pages, in the question’s words', () => {
    expect(pdfPagesPointingSentence({ bookmarks: 3, links: 2 }, 2)).toBe(
      '3 bookmarks and 2 links point to these pages. They will go nowhere.',
    );
    expect(pdfPagesPointingSentence({ bookmarks: 1, links: 0 }, 1)).toBe(
      '1 bookmark points to this page. It will go nowhere.',
    );
    expect(pdfPagesPointingSentence({ bookmarks: 0, links: 1 }, 1)).toBe(
      '1 link points to this page. It will go nowhere.',
    );
    expect(pdfPagesPointingSentence({ bookmarks: 0, links: 0 }, 4)).toBeNull();
  });
});
