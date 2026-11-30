// @vitest-environment jsdom

// Share as an icon button (docs/specs/004-interface-design/share-button.md): like Settings and Report a Bug beside it,
// named "Share" (a form tab's "Share Form"), its hover card saying the state, pressed and filled while shared, and
// opening the same dialog either way.

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ToolbarGroup } from './ToolbarGroup';
import { SHARE_COPY, ShareButton } from './ShareButton';
import { TOOLBAR_BUTTON_ON, TOOLBAR_ICON_BUTTON } from './toolbar-surface';
import { OFFICE_ROUND_BUTTON } from '@/components/office/office-icon-button';

afterEach(cleanup);

const inGroup = (node: React.ReactNode) =>
  render(<ToolbarGroup label="Actions">{node}</ToolbarGroup>);

describe('ShareButton', () => {
  it('is an icon button named Share in the actions group, the same as the chrome icons beside it', () => {
    inGroup(<ShareButton look="group" pressed={false} onOpen={vi.fn()} />);
    const share = screen.getByRole('button', { name: 'Share' });
    expect(share.className).toBe(`${TOOLBAR_ICON_BUTTON} `);
    expect(share.textContent).toBe('');
    expect(share.querySelector('svg')).toBeTruthy();
  });

  it('names itself beside its icon when Button Labels is on', () => {
    inGroup(<ShareButton look="group" pressed={false} onOpen={vi.fn()} labelled />);
    expect(screen.getByRole('button', { name: 'Share' }).textContent).toBe('Share');
  });

  it('opens the share dialog when pressed, shared or not', () => {
    const onOpen = vi.fn();
    inGroup(<ShareButton look="group" pressed onOpen={onOpen} />);
    fireEvent.click(screen.getByRole('button', { name: 'Share' }));
    expect(onOpen).toHaveBeenCalledOnce();
  });

  it('shows a shared document as pressed and filled', () => {
    inGroup(<ShareButton look="group" pressed onOpen={vi.fn()} />);
    const share = screen.getByRole('button', { name: 'Share' });
    expect(share.getAttribute('aria-pressed')).toBe('true');
    expect(share.className).toContain(TOOLBAR_BUTTON_ON);
  });

  it('leaves a private document unpressed and unfilled', () => {
    inGroup(<ShareButton look="group" pressed={false} onOpen={vi.fn()} />);
    const share = screen.getByRole('button', { name: 'Share' });
    expect(share.getAttribute('aria-pressed')).toBe('false');
    expect(share.className).not.toContain(TOOLBAR_BUTTON_ON);
  });

  it('says its state in the hover card', () => {
    inGroup(<ShareButton look="group" pressed onOpen={vi.fn()} />);
    fireEvent.focus(screen.getByRole('button', { name: 'Share' }));
    expect(screen.getByText(SHARE_COPY.document.on)).toBeTruthy();
  });

  it('is Share Form on a form tab, with the tour anchor it is given', () => {
    inGroup(
      <ShareButton
        look="group"
        subject="form"
        tourId="share-form"
        pressed={false}
        onOpen={vi.fn()}
      />,
    );
    const share = screen.getByRole('button', { name: 'Share Form' });
    expect(share.getAttribute('data-tour-id')).toBe('share-form');
  });

  it.each([
    [false, 'text-(--office-icon)'],
    [true, 'bg-(--office-share)'],
  ])('is a round icon button in the office title row (shared: %s)', (pressed, fill) => {
    render(<ShareButton look="office" pressed={pressed} onOpen={vi.fn()} />);
    const share = screen.getByRole('button', { name: 'Share' });
    expect(share.className).toContain(OFFICE_ROUND_BUTTON);
    expect(share.className).toContain(fill);
    expect(share.textContent).toBe('');
  });
});
