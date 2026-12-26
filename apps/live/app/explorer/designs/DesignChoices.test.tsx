// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('../explorer-surface', () => ({ useExplorerSurface: () => 'app' }));

import { DesignButton } from './DesignChoices';
import { currentExplorerDesign, forgetExplorerDesign, pickExplorerDesign } from './explorer-design';

// docs/specs/013-workspace/explorer-designs.md "Choosing one": nobody is stuck in the design they picked.
beforeEach(() => {
  localStorage.clear();
  forgetExplorerDesign();
  pickExplorerDesign('classic');
});
afterEach(cleanup);

describe('DesignButton', () => {
  it('lists the designs, the default first and the one in use ticked, and picks another', () => {
    render(<DesignButton />);
    fireEvent.click(screen.getByRole('button', { name: 'Design' }));
    const choices = screen.getAllByRole('menuitemcheckbox').map((row) => row.textContent);
    expect(choices).toEqual(['Split', 'Classic', 'Daybook', 'Index', 'Lightbox']);
    // Ticked for the eye as well as for a screen reader.
    const ticked = screen
      .getAllByRole('menuitemcheckbox')
      .filter((row) => row.querySelector('svg'));
    expect(ticked.map((row) => row.textContent)).toEqual(['Classic']);
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Split' }));
    expect(currentExplorerDesign()).toBe('split');
    expect(screen.queryByRole('menu')).toBeNull();
  });
});
