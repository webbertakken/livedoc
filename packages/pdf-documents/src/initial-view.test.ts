// document-tools.md "Initial view": the parts the live changes set, read where each is its part's value; the view
// shown, each part set over the file's; what changed; and the displays as the catalogue names them.
import { describe, expect, it } from 'vitest';
import { InitialView, INITIAL_DISPLAYS } from './initial-view';

describe('the initial view', () => {
  it('reads each part an entry sets, anything else as unset', () => {
    expect(
      InitialView.parseSet({ page: 'p:3', zoom: 1.5, display: 'two-cover', panel: true }),
    ).toEqual({ page: 'p:3', zoom: 1.5, display: 'two-cover', panel: true });
    expect(
      InitialView.parseSet({ page: 'three', zoom: 900, display: 'wide', panel: 'yes' }),
    ).toEqual({});
    expect(InitialView.parseSet({ zoom: 'fit-page' })).toEqual({ zoom: 'fit-page' });
  });

  it('shows the file’s, each part set over it', () => {
    const read = InitialView.none();
    expect(InitialView.shown(read, { zoom: 'fit-width', panel: true })).toEqual({
      page: null,
      zoom: 'fit-width',
      display: 'default',
      panel: true,
    });
  });

  it('sets only what changed', () => {
    const before = InitialView.none();
    expect(InitialView.delta(before, { ...before, display: 'single' })).toEqual({
      display: 'single',
    });
    expect(InitialView.delta(before, { ...before, page: 'n:abc', zoom: 2 })).toEqual({
      page: 'n:abc',
      zoom: 2,
    });
    expect(InitialView.isNone(InitialView.delta(before, before))).toBe(true);
  });

  it('names each display but Default as the catalogue does, and reads them back', () => {
    for (const display of INITIAL_DISPLAYS)
      expect(InitialView.displayOfLayout(InitialView.layoutOf(display))).toBe(display);
    expect(InitialView.layoutOf('two-continuous-cover')).toBe('TwoColumnRight');
    expect(InitialView.displayOfLayout('Sideways')).toBe('default');
  });

  it('keeps a scale within the zoom’s limits', () => {
    expect(InitialView.clampScale(0.01)).toBe(0.1);
    expect(InitialView.clampScale(100)).toBe(64);
  });
});
