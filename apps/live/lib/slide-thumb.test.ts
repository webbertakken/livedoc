import { describe, expect, it } from 'vitest';
import type { Tab } from '@livedoc/document';
import { getTheme, themeChartPalette } from './themes';
import { slideThumbFor } from './slide-thumb';

// docs/specs/012-collaboration/presentation-mode.md "The Slide Deck panel": a slide's picture is its elements.
describe('slideThumbFor', () => {
  // A slide stored for a page (docs/specs/034-text-documents/migration.md "Pages mode removed") shows nothing, so it
  // has no picture: not its page's fill, nor what lies on the page.
  it('draws no picture for a slide stored for a page', () => {
    const box = { id: 'b', type: 'shape', shape: 'square', x: 20, y: 20, width: 100, height: 60 };
    const tab = {
      id: 't',
      name: 'T',
      elements: [box],
      pages: [
        {
          id: 'p',
          orientation: 'portrait',
          background: { fill: { kind: 'solid', color: '#fef3c7' } },
        },
      ],
    } as unknown as Tab;
    const thumb = slideThumbFor({ id: 's', tabId: 't', elementIds: [], pageId: 'p' }, tab, {
      iconsLoaded: true,
    });
    expect(thumb).toBeNull();
  });

  it('draws a chart in the tab theme’s colours, as the canvas does, not the built-in ramp', () => {
    const chart = {
      id: 'c',
      type: 'shape',
      shape: 'bar-chart',
      x: 0,
      y: 0,
      width: 300,
      height: 200,
      pieSlices: [
        { label: 'A', value: 1 },
        { label: 'B', value: 2 },
        { label: 'C', value: 3 },
      ],
    };
    const charted = { id: 't', name: 'T', elements: [chart] } as unknown as Tab;
    const thumb = slideThumbFor({ id: 's', tabId: 't', elementIds: ['c'] }, charted, {
      iconsLoaded: true,
    })!;
    for (const colour of themeChartPalette(getTheme(undefined)).slice(0, 3))
      expect(thumb.markup).toContain(`fill="${colour}"`);
  });
});
