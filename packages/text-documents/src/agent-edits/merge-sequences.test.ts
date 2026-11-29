import { describe, expect, it } from 'vitest';
import { mergeSequences, type MergeChunk } from './merge-sequences';

const same = (a: string, b: string) => a === b;
const merge = (base: string, ours: string, theirs: string) =>
  mergeSequences([...base], [...ours], [...theirs], same);

/** Each chunk as its kind and the text of each side. */
const read = (chunks: MergeChunk[], base: string, ours: string, theirs: string) =>
  chunks.map((c) => [
    c.kind,
    base.slice(c.base.from, c.base.to),
    ours.slice(c.ours.from, c.ours.to),
    theirs.slice(c.theirs.from, c.theirs.to),
  ]);

describe('mergeSequences', () => {
  it('reads unchanged sequences as one stable stretch', () => {
    expect(read(merge('abc', 'abc', 'abc'), 'abc', 'abc', 'abc')).toEqual([
      ['stable', 'abc', 'abc', 'abc'],
    ]);
  });

  it('names the side that changed a stretch', () => {
    expect(read(merge('abcde', 'aXcde', 'abcYe'), 'abcde', 'aXcde', 'abcYe')).toEqual([
      ['stable', 'a', 'a', 'a'],
      ['ours', 'b', 'X', 'b'],
      ['stable', 'c', 'c', 'c'],
      ['theirs', 'd', 'd', 'Y'],
      ['stable', 'e', 'e', 'e'],
    ]);
  });

  it('reads the same change on both sides as both', () => {
    expect(read(merge('abc', 'aXc', 'aXc'), 'abc', 'aXc', 'aXc')).toEqual([
      ['stable', 'a', 'a', 'a'],
      ['both', 'b', 'X', 'X'],
      ['stable', 'c', 'c', 'c'],
    ]);
  });

  it('reads different changes to one stretch as a conflict', () => {
    expect(read(merge('abc', 'aXc', 'aYc'), 'abc', 'aXc', 'aYc')).toEqual([
      ['stable', 'a', 'a', 'a'],
      ['conflict', 'b', 'X', 'Y'],
      ['stable', 'c', 'c', 'c'],
    ]);
  });

  it('places insertions and removals at either end', () => {
    expect(read(merge('ab', 'Xab', 'a'), 'ab', 'Xab', 'a')).toEqual([
      ['ours', '', 'X', ''],
      ['stable', 'a', 'a', 'a'],
      ['theirs', 'b', 'b', ''],
    ]);
  });

  it('merges empty sequences', () => {
    expect(merge('', '', '')).toEqual([]);
    expect(read(merge('', 'X', 'Y'), '', 'X', 'Y')).toEqual([['conflict', '', 'X', 'Y']]);
    expect(read(merge('', '', 'Y'), '', '', 'Y')).toEqual([['theirs', '', '', 'Y']]);
  });

  it('reads insertions at the same place on both sides as a conflict', () => {
    expect(read(merge('ac', 'aXc', 'aYc'), 'ac', 'aXc', 'aYc')).toEqual([
      ['stable', 'a', 'a', 'a'],
      ['conflict', '', 'X', 'Y'],
      ['stable', 'c', 'c', 'c'],
    ]);
  });

  it('keeps changes that only meet at an edge apart', () => {
    expect(read(merge('ab', 'aB', 'aXb'), 'ab', 'aB', 'aXb')).toEqual([
      ['stable', 'a', 'a', 'a'],
      ['theirs', '', '', 'X'],
      ['ours', 'b', 'B', 'b'],
    ]);
  });

  it('groups a change overlapping two of the other side’s as one conflict', () => {
    expect(read(merge('abcde', 'aXcYe', 'aZe'), 'abcde', 'aXcYe', 'aZe')).toEqual([
      ['stable', 'a', 'a', 'a'],
      ['conflict', 'bcd', 'XcY', 'Z'],
      ['stable', 'e', 'e', 'e'],
    ]);
  });
});
