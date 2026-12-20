// docs/specs/035-pdf-documents/document-tools.md "Pictures and marks", "Options": pictures by their pixels and boxes,
// marks by their names or kinds and boxes; headers and footers left out of a page's words where asked.
import { describe, expect, it } from 'vitest';
import { comparedText } from './compare-margins';
import { compareMarks, comparePictures, pictureDigest, type CompareBox } from './compare-objects';
import { PageText } from './page-text';

const PAGES = { left: 0, right: 1 };
const box = (left: number, bottom: number): CompareBox => [left, bottom, left + 100, bottom + 100];

describe('comparePictures', () => {
  it('finds nothing where the same pixels are drawn, moved or resized', () => {
    expect(
      comparePictures(
        [{ box: box(0, 0), digest: 'a' }],
        [{ box: box(300, 300), digest: 'a' }],
        PAGES,
      ),
    ).toEqual([]);
  });

  it('pairs pictures whose pixels differ and whose boxes overlap as one changed', () => {
    expect(
      comparePictures(
        [{ box: box(0, 0), digest: 'a' }],
        [{ box: box(50, 50), digest: 'b' }],
        PAGES,
      ),
    ).toEqual([{ kind: 'picture-changed', ...PAGES, leftBox: box(0, 0), rightBox: box(50, 50) }]);
  });

  it('says a picture alone added or removed', () => {
    expect(
      comparePictures(
        [{ box: box(0, 0), digest: 'a' }],
        [{ box: box(400, 400), digest: 'b' }],
        PAGES,
      ),
    ).toEqual([
      { kind: 'picture-added', ...PAGES, rightBox: box(400, 400) },
      { kind: 'picture-removed', ...PAGES, leftBox: box(0, 0) },
    ]);
  });

  it('counts a picture drawn twice twice', () => {
    const one = { box: box(0, 0), digest: 'a' };
    expect(comparePictures([one], [one, { ...one, box: box(400, 0) }], PAGES)).toEqual([
      { kind: 'picture-added', ...PAGES, rightBox: box(400, 0) },
    ]);
  });

  it('digests equal pixels equally, and differing ones not', () => {
    expect(pictureDigest(new Uint8Array([1, 2]), 1, 1)).toBe(
      pictureDigest(new Uint8Array([1, 2]), 1, 1),
    );
    expect(pictureDigest(new Uint8Array([1, 2]), 1, 1)).not.toBe(
      pictureDigest(new Uint8Array([2, 1]), 1, 1),
    );
  });
});

describe('compareMarks', () => {
  it('matches a mark by its name though its box moved', () => {
    expect(
      compareMarks(
        [{ id: 'n1', kind: 'highlight', box: box(0, 0) }],
        [{ id: 'n1', kind: 'highlight', box: box(200, 0) }],
        PAGES,
      ),
    ).toEqual([]);
  });

  it('matches a mark the file names by object number by its kind and box, within the tolerance', () => {
    const left = [{ id: 'o:12', kind: 'square', box: box(0, 0) }];
    expect(compareMarks(left, [{ id: 'o:40', kind: 'square', box: box(1, 1) }], PAGES)).toEqual([]);
    expect(compareMarks(left, [{ id: 'o:40', kind: 'square', box: box(5, 0) }], PAGES)).toEqual([
      { kind: 'mark-added', ...PAGES, mark: 'square', rightBox: box(5, 0) },
      { kind: 'mark-removed', ...PAGES, mark: 'square', leftBox: box(0, 0) },
    ]);
  });

  it('leaves out links, popups and fields', () => {
    expect(
      compareMarks(
        [],
        [
          { id: 'o:1', kind: 'link', box: box(0, 0) },
          { id: 'o:2', kind: 'popup', box: box(0, 0) },
          { id: 'o:3', kind: 'widget', box: box(0, 0) },
        ],
        PAGES,
      ),
    ).toEqual([]);
  });
});

describe('comparedText', () => {
  // Two lines on a page 792 points tall: a footer at 30 points, the body at 400.
  const page = (marked: number[] | null) =>
    PageText.of(
      [...'Body\nPage 1'].map((character) => character.codePointAt(0)!),
      [
        ...Array.from({ length: 4 }, () => [72, 400, 80, 412]).flat(),
        0,
        0,
        0,
        0,
        ...Array.from({ length: 6 }, () => [72, 30, 80, 42]).flat(),
      ],
      { marked },
    );

  it('keeps the text as it is unless asked', () => {
    expect(comparedText(page(null), 792, false)).toBe('Body\nPage 1');
  });

  it('spaces out a line within the margin of an untagged page, keeping every place', () => {
    expect(comparedText(page(null), 792, true)).toBe('Body\n      ');
  });

  it('spaces out what a tagged page marks as an artifact, wherever it lies', () => {
    const marked = [0, 0, 0, 0, -1, ...Array.from({ length: 6 }, () => PageText.ARTIFACT)];
    marked[0] = PageText.ARTIFACT;
    expect(comparedText(page(marked), 792, true)).toBe(' ody\n      ');
  });
});
