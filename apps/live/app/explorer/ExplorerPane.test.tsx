// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const design = vi.hoisted(() => ({ current: 'split' }));
vi.mock('./designs/explorer-design', () => ({ useExplorerDesign: () => design.current }));
vi.mock('./ClassicPane', () => ({ ClassicPane: () => <p>Classic’s section</p> }));

import { ExplorerPane } from './ExplorerPane';

// docs/specs/013-workspace/explorer-designs.md "Choosing one".
afterEach(cleanup);

describe('ExplorerPane', () => {
  it('draws the section in Classic', async () => {
    design.current = 'classic';
    render(<ExplorerPane />);
    expect(await screen.findByText('Classic’s section')).toBeTruthy();
  });

  it('draws nothing in a design that draws its sections itself', () => {
    design.current = 'split';
    expect(render(<ExplorerPane />).container.innerHTML).toBe('');
  });
});
