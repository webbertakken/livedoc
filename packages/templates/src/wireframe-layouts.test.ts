import { describe, expect, it } from 'vitest';
import {
  WIREFRAME_DEVICE_IDS,
  isBoxed,
  layOutPages,
  newWireframePage,
  pageContentBox,
  pageScreenRect,
} from '@livedoc/document';
import { buildPageLayout } from './page-layout-build';
import { WIREFRAME_LAYOUTS, wireframeLayoutsFor } from './wireframe-layouts';
import { layoutCatalogueFor } from './layout-catalogue';

describe('wireframe layouts', () => {
  it('offers a watch its own and every other device the rest', () => {
    expect(wireframeLayoutsFor('watch').layouts.every((l) => l.id.startsWith('wf-watch'))).toBe(
      true,
    );
    expect(wireframeLayoutsFor('phone').layouts.some((l) => l.id.startsWith('wf-watch'))).toBe(
      false,
    );
    expect(layoutCatalogueFor('wireframe').layouts).toHaveLength(WIREFRAME_LAYOUTS.length);
  });

  it.each(WIREFRAME_DEVICE_IDS)('%s: every layout it is offered lands on its screen', (device) => {
    for (const landscape of [false, true]) {
      const [page] = layOutPages([
        { ...newWireframePage('p', device), orientation: landscape ? 'landscape' : 'portrait' },
      ]);
      const screen = pageScreenRect(page!);
      const box = pageContentBox(page!);
      const cls = device === 'watch' ? 'watch' : 'phone';
      for (const layout of wireframeLayoutsFor(cls).layouts) {
        const els = buildPageLayout(layout.id, page!);
        expect(els.length).toBeGreaterThan(0);
        for (const el of els) {
          if (!isBoxed(el)) continue;
          // Every part's centre is on the screen (a divider may run to its edges).
          const cx = el.x + el.width / 2;
          const cy = el.y + el.height / 2;
          expect(
            cx >= screen.x - 1 && cx <= screen.x + screen.width + 1,
            `${device} ${layout.id} x`,
          ).toBe(true);
          expect(
            cy >= screen.y - 1 && cy <= screen.y + screen.height + 1,
            `${device} ${layout.id} y`,
          ).toBe(true);
        }
        void box;
      }
    }
  });
});
