import { describe, expect, it } from 'vitest';
import { markOfRef, markRefs } from './mark-refs';

// agents.md "How each view reads": a ref is the shortest start of a mark's id, four characters at least, no other shares.
describe('markRefs', () => {
  it('shortens each id to the start no other shares', () => {
    const ids = ['abcdef', 'abcxyz', 'q1', 'zzzzzz'];
    expect(ids.map(markRefs(ids))).toEqual(['abcd', 'abcx', 'q1', 'zzzz']);
  });
});

describe('markOfRef', () => {
  const ids = ['abcdef', 'abcxyz', 'o:12'];
  it('names the id itself, or the one it starts', () => {
    expect(markOfRef(ids, 'o:12')).toBe('o:12');
    expect(markOfRef(ids, 'abcd')).toBe('abcdef');
  });
  it('names nothing for a ref of no id, or of several', () => {
    expect(markOfRef(ids, 'zz')).toBeNull();
    expect(markOfRef(ids, 'abc')).toBeNull();
  });
});
