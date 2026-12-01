// @vitest-environment jsdom
// docs/specs/035-pdf-documents/comments.md "The comments panel": the ⋮ "More comment actions" lists what the person may
// do, a disabled item doing nothing; with nothing to offer it is not drawn.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OfficeCommentsMenu } from './OfficeCommentsMenu';

afterEach(cleanup);

describe('OfficeCommentsMenu', () => {
  it('opens, chooses an item and closes, a disabled one doing nothing', () => {
    const onChoose = vi.fn();
    render(
      <OfficeCommentsMenu
        items={[
          { id: 'a', label: 'Resolve all' },
          { id: 'b', label: 'Delete all', disabled: true },
        ]}
        onChoose={onChoose}
      />,
    );
    const more = screen.getByRole('button', { name: 'More comment actions' });
    expect(more.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(more);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete all' }));
    expect(onChoose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Resolve all' }));
    expect(onChoose).toHaveBeenCalledWith('a');
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('is not drawn with nothing to offer', () => {
    render(<OfficeCommentsMenu items={[]} onChoose={vi.fn()} />);
    expect(screen.queryByRole('button')).toBeNull();
  });
});
