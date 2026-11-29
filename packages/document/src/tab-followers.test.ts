import { describe, expect, it } from 'vitest';
import type { Tab } from './index';
import { insertTabsAfter, newTabSeed } from './tab-followers';

const tab = (id: string): Tab => ({ id, name: id, elements: [] });

const source: Tab = {
  id: 's',
  name: 'Source',
  elements: [],
  theme: 'slate',
  backgroundPattern: 'grid',
  backgroundColor: '#fdf2f8',
  backgroundOpacity: 0.8,
  patternColor: '#fbcfe8',
  font: 'caveat',
};

// A tab added from the tab bar carries the look of the tab it was added from.
describe('newTabSeed', () => {
  it('carries the source tab’s theme, canvas and type', () => {
    expect(newTabSeed(source)).toEqual({
      theme: 'slate',
      backgroundPattern: 'grid',
      backgroundColor: '#fdf2f8',
      backgroundOpacity: 0.8,
      patternColor: '#fbcfe8',
      font: 'caveat',
      defaultTextSize: 'sm',
    });
  });

  // docs/specs/007-editor/editor-modes.md "Where the mode lives": the look is the seed's, the mode
  // newTabOpening's (the creator's mode), never the source's stored field.
  it('never carries an opening mode, even from a tab that opens in Draw', () => {
    expect(newTabSeed({ ...source, opensIn: 'draw' }).opensIn).toBeUndefined();
  });

  it('falls back to defaults with no source tab', () => {
    expect(newTabSeed(undefined)).toEqual({});
  });
});

describe('insertTabsAfter', () => {
  const tabs = [tab('a'), tab('b'), tab('c')];

  it('puts the followers straight after the tab, in order', () => {
    expect(insertTabsAfter(tabs, 'b', [tab('x'), tab('y')]).map((t) => t.id)).toEqual([
      'a',
      'b',
      'x',
      'y',
      'c',
    ]);
  });

  it('appends them when the tab is gone, and changes nothing with none', () => {
    expect(insertTabsAfter(tabs, 'z', [tab('x')]).map((t) => t.id)).toEqual(['a', 'b', 'c', 'x']);
    expect(insertTabsAfter(tabs, 'b', [])).toEqual(tabs);
  });
});
