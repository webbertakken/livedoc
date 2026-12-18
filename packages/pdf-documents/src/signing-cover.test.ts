import { describe, expect, it } from 'vitest';
import type { OfficeComment } from '@livedoc/document';
import { PdfLiveChanges } from './live-changes';
import { Mark, type Quad } from './mark';
import { PdfChange } from './pdf-change';
import { SigningCover } from './signing-cover';
import { PdfThreads } from './threads';

const QUAD: Quad = [72, 716, 300, 716, 72, 700, 300, 700];
const highlight = (id: string, author: string) =>
  Mark.highlight({
    id,
    page: 'p:1',
    quads: [QUAD],
    text: 'words',
    colour: '#fdf1a9',
    opacity: 1,
    author,
    createdAt: 1_795_000_000_000,
  })!;
const comment = (id: string, name: string, fromFile = false): OfficeComment => ({
  id,
  text: 'Looks right.',
  at: 1_795_000_000_000,
  author: { name, colour: '#336699', ...(fromFile ? { fromFile: true as const } : {}) },
});
const fill = (field: string, by: string) =>
  PdfChange.fill({ field, value: 'yes', by, at: 1_795_000_000_000 });

// signing.md "Certificate signatures": What it covers.
describe('SigningCover.read', () => {
  it('covers the pages alone where no live changes wait to be written in', () => {
    expect(SigningCover.read(PdfLiveChanges.load(), 3)).toEqual({
      pages: 3,
      marks: 0,
      fieldValues: 0,
      comments: 0,
      removals: 0,
      turns: 0,
      names: [],
    });
  });

  it('counts each kind of live change and names who made them, once each, sorted', () => {
    const doc = PdfLiveChanges.load();
    PdfLiveChanges.addMark(doc, highlight('m1', 'Grace Hopper'));
    PdfLiveChanges.addMark(doc, highlight('m2', 'Ada Lovelace'));
    PdfChange.apply(doc, fill('applicant.name', 'Ada Lovelace'));
    PdfChange.apply(doc, PdfChange.removeFromFile('o:12', 'mark'));
    PdfChange.apply(doc, PdfChange.removeFromFile('o:14', 'field'));
    PdfChange.apply(doc, PdfChange.turnPage('p:1', null, 90)!);
    PdfThreads.begin(doc, 'm1', comment('c1', 'Katherine Johnson'), null);
    PdfThreads.reply(doc, 'm1', comment('c2', 'Ada Lovelace'), null);

    expect(SigningCover.read(doc, 2)).toEqual({
      pages: 2,
      marks: 2,
      fieldValues: 1,
      comments: 2,
      removals: 2,
      turns: 1,
      names: ['Ada Lovelace', 'Grace Hopper', 'Katherine Johnson'],
    });
  });

  it("leaves out a file's own comments and names that are blank", () => {
    const doc = PdfLiveChanges.load();
    PdfLiveChanges.addMark(doc, highlight('m1', '  '));
    PdfThreads.begin(doc, 'm1', comment('c1', 'Imported Ivy', true), null);

    const cover = SigningCover.read(doc, 1);

    expect(cover.comments).toBe(0);
    expect(cover.names).toEqual([]);
  });

  it('says whether anything waits to be written in', () => {
    const doc = PdfLiveChanges.load();
    expect(SigningCover.waiting(SigningCover.read(doc, 1))).toBe(false);
    PdfChange.apply(doc, PdfChange.turnPage('p:1', null, 180)!);
    expect(SigningCover.waiting(SigningCover.read(doc, 1))).toBe(true);
  });
});
