// docs/specs/013-workspace/explorer-selection.md "The model": the selection of the place in view, by document id, in
// list order, of the documents still listed.
import { describe, expect, it } from 'vitest';
import { ExplorerSelection } from './explorer-selection';

describe('ExplorerSelection', () => {
  it('starts empty', () => {
    const s = ExplorerSelection.empty();
    expect(ExplorerSelection.size(s)).toBe(0);
    expect(ExplorerSelection.has(s, 'a')).toBe(false);
  });

  it('selects a set of documents together, replacing what was selected, without repeats', () => {
    const s = ExplorerSelection.of(['a', 'b', 'a']);
    expect(ExplorerSelection.ids(s)).toEqual(['a', 'b']);
    expect(ExplorerSelection.ids(ExplorerSelection.of(['c']))).toEqual(['c']);
  });

  it('answers the selected documents still listed, in list order', () => {
    const s = ExplorerSelection.of(['c', 'a', 'gone']);
    expect(ExplorerSelection.listed(s, ['a', 'b', 'c'])).toEqual(['a', 'c']);
  });

  it('lets documents go, and the anchor with them', () => {
    const s = ExplorerSelection.toggle(ExplorerSelection.of(['a', 'b']), 'c');
    const kept = ExplorerSelection.without(s, ['c', 'z']);
    expect(ExplorerSelection.ids(kept)).toEqual(['a', 'b']);
    expect(kept.anchor).toBeNull();
    const anchored = ExplorerSelection.without(s, ['a']);
    expect(anchored.anchor).toBe('c');
    expect(ExplorerSelection.without(s, ['z'])).toBe(s);
  });

  it('clears', () => {
    expect(ExplorerSelection.size(ExplorerSelection.clear())).toBe(0);
  });
});

// docs/specs/013-workspace/explorer-selection.md "Selecting": the anchor, a toggle, a range and every listed document.
describe('ExplorerSelection gestures', () => {
  const listed = ['a', 'b', 'c', 'd', 'e'];

  it('selects one alone and makes it the anchor', () => {
    const s = ExplorerSelection.only('c');
    expect(ExplorerSelection.ids(s)).toEqual(['c']);
    expect(s.anchor).toBe('c');
  });

  it('toggles one in and out, each time the anchor', () => {
    let s = ExplorerSelection.toggle(ExplorerSelection.only('a'), 'c');
    expect(ExplorerSelection.listed(s, listed)).toEqual(['a', 'c']);
    expect(s.anchor).toBe('c');
    s = ExplorerSelection.toggle(s, 'a');
    expect(ExplorerSelection.listed(s, listed)).toEqual(['c']);
    expect(s.anchor).toBe('a');
  });

  it('selects from the anchor to a document, either way, keeping the anchor', () => {
    const s = ExplorerSelection.only('b');
    const down = ExplorerSelection.range(s, 'd', listed);
    expect(ExplorerSelection.listed(down, listed)).toEqual(['b', 'c', 'd']);
    expect(down.anchor).toBe('b');
    const up = ExplorerSelection.range(down, 'a', listed);
    expect(ExplorerSelection.listed(up, listed)).toEqual(['a', 'b']);
  });

  it('starts a range at the first listed document without an anchor, or with one no longer listed', () => {
    expect(
      ExplorerSelection.listed(
        ExplorerSelection.range(ExplorerSelection.empty(), 'c', listed),
        listed,
      ),
    ).toEqual(['a', 'b', 'c']);
    const gone = ExplorerSelection.only('zz');
    expect(ExplorerSelection.listed(ExplorerSelection.range(gone, 'b', listed), listed)).toEqual([
      'a',
      'b',
    ]);
  });

  it('selects one alone for a range to a document not listed', () => {
    const s = ExplorerSelection.range(ExplorerSelection.only('b'), 'zz', listed);
    expect(ExplorerSelection.ids(s)).toEqual(['zz']);
  });

  it('selects every listed document, keeping the anchor', () => {
    const s = ExplorerSelection.all(ExplorerSelection.only('c'), listed);
    expect(ExplorerSelection.ids(s)).toEqual(listed);
    expect(s.anchor).toBe('c');
  });

  it('keeps no anchor when emptied or made of many at once', () => {
    expect(ExplorerSelection.empty().anchor).toBeNull();
    expect(ExplorerSelection.of(['a', 'b']).anchor).toBeNull();
  });
});
