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

  it('clears', () => {
    expect(ExplorerSelection.size(ExplorerSelection.clear())).toBe(0);
  });
});
