import { describe, expect, it } from 'vitest';
import { ignoreMatcher } from './ignore-globs';

describe('ignoreMatcher', () => {
  it('matches nothing without globs', () => {
    expect(ignoreMatcher([])('a.fodt')).toBe(false);
  });

  it('matches a name-only glob at any depth', () => {
    const ignored = ignoreMatcher(['*.tmp']);
    expect(ignored('a.tmp')).toBe(true);
    expect(ignored('x/y/a.tmp')).toBe(true);
    expect(ignored('a.tmp.fodt')).toBe(false);
  });

  it('keeps `*` within a name', () => {
    const ignored = ignoreMatcher(['drafts/*.fodt']);
    expect(ignored('drafts/a.fodt')).toBe(true);
    expect(ignored('drafts/x/a.fodt')).toBe(false);
    expect(ignored('other/drafts/a.fodt')).toBe(false);
  });

  it('lets `**` cross any number of directories', () => {
    const ignored = ignoreMatcher(['drafts/**']);
    expect(ignored('drafts/a.fodt')).toBe(true);
    expect(ignored('drafts/x/y/a.fodt')).toBe(true);
    expect(ignored('draftsy/a.fodt')).toBe(false);
    expect(ignoreMatcher(['**/old/*.docx'])('a/b/old/c.docx')).toBe(true);
    expect(ignoreMatcher(['**/old/*.docx'])('old/c.docx')).toBe(true);
  });

  it('matches one character with `?`', () => {
    const ignored = ignoreMatcher(['v?.fodt']);
    expect(ignored('v1.fodt')).toBe(true);
    expect(ignored('v10.fodt')).toBe(false);
    expect(ignored('v/.fodt')).toBe(false);
  });

  it('takes every other character literally', () => {
    const ignored = ignoreMatcher(['notes (v1).fodt', 'a+b.docx']);
    expect(ignored('notes (v1).fodt')).toBe(true);
    expect(ignored('notes v1.fodt')).toBe(false);
    expect(ignored('a+b.docx')).toBe(true);
    expect(ignored('aab.docx')).toBe(false);
  });

  it('reads a leading `./` and a leading `/` as the directory itself', () => {
    expect(ignoreMatcher(['./drafts/**'])('drafts/a.fodt')).toBe(true);
    expect(ignoreMatcher(['/a.fodt'])('a.fodt')).toBe(true);
    expect(ignoreMatcher(['/a.fodt'])('x/a.fodt')).toBe(false);
  });
});
