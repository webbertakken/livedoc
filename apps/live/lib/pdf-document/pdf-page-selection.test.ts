import { describe, expect, it } from 'vitest';
import { PageName } from '@livedoc/pdf-documents';
import { PageSelection } from './pdf-page-selection';

// docs/specs/035-pdf-documents/organising-pages.md "The organise view": a press selects its page alone, ⇧ the run from
// the page pressed last, ⌘ adds or takes away one; a box selects what it touches, added with ⇧ or ⌘; ⌘A all; the
// selection is held by page name, in the live order, a page deleted leaving it.

const order = [1, 2, 3, 4, 5].map(PageName.ofObject);
const [a, b, c, d, e] = order;
const z = PageName.ofObject(99);
const names = (selection: PageSelection) => PageSelection.inOrder(selection, order);

describe('PageSelection', () => {
  it('selects a pressed page alone, and makes it the anchor', () => {
    const picked = PageSelection.press(PageSelection.pick(order.slice(0, 3)), order, order[3]!, {});
    expect(names(picked)).toEqual([d]);
    expect(picked.anchor).toBe(d);
  });

  it('selects the run from the anchor with ⇧, either way, keeping the anchor', () => {
    const from = PageSelection.only(order[3]!);
    const run = PageSelection.press(from, order, order[1]!, { extend: true });
    expect(names(run)).toEqual([b, c, d]);
    expect(run.anchor).toBe(d);
    expect(names(PageSelection.press(run, order, order[4]!, { extend: true }))).toEqual([d, e]);
  });

  it('takes a run from the first page where there is no anchor', () => {
    expect(
      names(PageSelection.press(PageSelection.empty, order, order[2]!, { extend: true })),
    ).toEqual([a, b, c]);
  });

  it('adds or takes away one page with ⌘', () => {
    const one = PageSelection.only(order[0]!);
    const two = PageSelection.press(one, order, order[2]!, { toggle: true });
    expect(names(two)).toEqual([a, c]);
    expect(names(PageSelection.press(two, order, order[0]!, { toggle: true }))).toEqual([c]);
  });

  it('selects every page with all', () => {
    expect(names(PageSelection.all(order))).toEqual(order);
  });

  it('selects what a box touches, alone or added', () => {
    const before = PageSelection.only(order[0]!);
    expect(names(PageSelection.box(before, [order[2]!, order[3]!], false))).toEqual([c, d]);
    expect(names(PageSelection.box(before, [order[2]!], true))).toEqual([a, c]);
  });

  it('reads the selection in the live order, a page no longer shown left out', () => {
    const picked = PageSelection.pick([e!, a!, z]);
    expect(names(picked)).toEqual([a, e]);
    expect(PageSelection.has(picked, z)).toBe(true);
  });
});
