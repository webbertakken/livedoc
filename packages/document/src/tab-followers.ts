// A tab made from another, and placed after it: the look it carries (the theme, canvas styling and text size of the
// tab it was made from, so someone mid-diagram keeps their visual context) and where it goes. Shared by the editor's
// "+ tab", a template's later tabs and a linked spreadsheet's Dashboard, in the editor and the api alike.
import type { Tab } from './index';

/**
 * The look a tab made from `source` starts with. Never an editor mode: the mode is the maker's
 * (docs/specs/007-editor/editor-modes.md "Where the mode lives").
 */
export function newTabSeed(source: Tab | undefined): Partial<Tab> {
  if (!source) return {};
  return {
    theme: source.theme,
    backgroundPattern: source.backgroundPattern,
    backgroundColor: source.backgroundColor,
    backgroundOpacity: source.backgroundOpacity,
    patternColor: source.patternColor,
    font: source.font,
    // Small (docs/specs/004-interface-design/fonts.md) when the source has no explicit size.
    defaultTextSize: source.defaultTextSize ?? 'sm',
  };
}

/** `tabs` with `followers` inserted straight after the tab `afterId` (at the end if it is gone). */
export function insertTabsAfter(tabs: readonly Tab[], afterId: string, followers: Tab[]): Tab[] {
  if (followers.length === 0) return [...tabs];
  const at = tabs.findIndex((t) => t.id === afterId);
  if (at < 0) return [...tabs, ...followers];
  return [...tabs.slice(0, at + 1), ...followers, ...tabs.slice(at + 1)];
}
