// @vitest-environment jsdom

// The actions group, the top line's right (docs/specs/007-editor/toolbar-layout.md "The top line"): Search,
// Settings, the appearance toggle, a divider, the document actions that apply (Start Tour while offered, Make a Copy,
// Present, Share or Share Form), then Report a Bug and the account control.

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/auth-config', () => ({ useSignInAvailable: () => true, useSignInMode: () => 'on' }));
vi.mock('@/components/providers/deferred-auth', () => ({
  useDeferredAuth: () => ({
    authLoaded: true,
    isSignedIn: true,
    user: { name: 'Webber Takken', email: 'w@example.com' },
    signOut: vi.fn(),
  }),
}));
vi.mock('@/components/chrome/auth-shared', () => ({
  useAuthHrefs: () => ({ signInHref: '/sign-in/' }),
}));
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

const { ActionsGroup } = await import('./ActionsGroup');
const { setFormShareHost } = await import('@/lib/form-share-store');
const { publishTourOffer, resetTourOffersForTests } = await import('@/components/tour/tour-offer');
const { resetTourOfferButtonForTests } = await import('@/components/tour/TourOfferButton');

afterEach(() => {
  cleanup();
  act(() => {
    setFormShareHost(null);
    resetTourOffersForTests();
  });
  resetTourOfferButtonForTests();
});

type Props = ComponentProps<typeof ActionsGroup>;
const base: Props = {
  onOpenSearch: vi.fn(),
  onOpenSettings: vi.fn(),
  documentActions: true,
  showShare: true,
  shareable: false,
  onOpenShare: vi.fn(),
};
const renderGroup = (props: Partial<Props> = {}) => render(<ActionsGroup {...base} {...props} />);

// The group's parts, each the names of its controls in order.
const parts = () =>
  [...document.querySelectorAll('[data-toolbar-actions] [data-toolbar-part]')]
    .map((part) =>
      [...part.querySelectorAll('button, a')]
        .filter((el) => !el.closest('[role="menu"]'))
        .map((el) => el.getAttribute('aria-label') ?? el.textContent?.trim()),
    )
    .filter((names) => names.length > 0);

describe('ActionsGroup', () => {
  it('holds the chrome trio, the document actions, then Report a Bug and the account, each a part', () => {
    renderGroup({ present: { slideCount: 2, starting: false, onPresent: vi.fn() } });
    const [trio, actions, account] = parts();
    expect(trio).toEqual(['Search', 'Application settings', expect.stringMatching(/^Appearance/)]);
    expect(actions).toEqual(['Present', 'Share']);
    // Report a Bug stands beside the account (docs/specs/004-interface-design/report-a-bug-entries.md).
    expect(account).toEqual(['Report a Bug', 'Account menu']);
  });

  // docs/specs/012-collaboration/workshop-mode.md "The control": first among the document actions, only when offered.
  it('leads the document actions with the Workshop control when it is offered', () => {
    const onToggle = vi.fn();
    renderGroup({ workshop: { on: false, onToggle } });
    expect(parts()[1]).toEqual(['Workshop', 'Share']);
    fireEvent.click(screen.getByRole('button', { name: 'Workshop' }));
    expect(onToggle).toHaveBeenCalledWith(true);
    cleanup();
    renderGroup();
    expect(screen.queryByRole('button', { name: 'Workshop' })).toBeNull();
  });

  it('is a named toolbar at the top right the strip keeps clear of', () => {
    renderGroup();
    const group = screen.getByRole('toolbar', { name: 'Actions' });
    expect(group.hasAttribute('data-toolbar-actions')).toBe(true);
    // The top line places it at the right (TopLine).
    expect(group.className).toContain('ml-auto');
    expect(group.getAttribute('data-region')).toBe('header');
  });

  it('offers Share to someone who may share, Make a Copy to a visitor, never both', () => {
    renderGroup();
    expect(screen.getByRole('button', { name: 'Share' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Copy' })).toBeNull();
    cleanup();
    const onMakeCopy = vi.fn();
    renderGroup({ showShare: false, onMakeCopy });
    expect(screen.queryByRole('button', { name: 'Share' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
    expect(onMakeCopy).toHaveBeenCalledOnce();
  });

  it('reads Copying and refuses a second press while the copy is made', () => {
    renderGroup({ showShare: false, onMakeCopy: vi.fn(), copying: true });
    expect(screen.getByRole('button', { name: 'Copying' })).toHaveProperty('disabled', true);
  });

  it('shows a shared document as pressed', () => {
    renderGroup({ shareable: true });
    expect(screen.getByRole('button', { name: 'Share' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('puts Present before Share and starts the deck; Starting refuses a second press', () => {
    const onPresent = vi.fn();
    renderGroup({ present: { slideCount: 3, starting: false, onPresent } });
    const present = screen.getByRole('button', { name: 'Present' });
    const share = screen.getByRole('button', { name: 'Share' });
    expect(present.compareDocumentPosition(share) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(present);
    expect(onPresent).toHaveBeenCalledOnce();
    cleanup();
    renderGroup({ present: { slideCount: 3, starting: true, onPresent } });
    expect(screen.getByRole('button', { name: 'Starting' })).toHaveProperty('disabled', true);
  });

  it('swaps Share for Share Form on a form tab, one share button, never two', () => {
    const open = vi.fn();
    act(() => setFormShareHost({ published: false, open }));
    renderGroup();
    expect(screen.queryByRole('button', { name: 'Share' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Share Form' }));
    expect(open).toHaveBeenCalledOnce();
  });

  it('leads the document actions with Start Tour while one is offered', () => {
    act(() =>
      publishTourOffer('diagram', { id: 'diagram', name: 'Diagram', rank: 1, start: vi.fn() }),
    );
    renderGroup();
    expect(parts()[1]![0]).toBe('Start Diagram Tour');
  });

  it('through the welcome flow, holds the account control and Report a Bug alone', () => {
    renderGroup({
      documentActions: false,
      present: { slideCount: 1, starting: false, onPresent: vi.fn() },
    });
    expect(parts()).toEqual([['Report a Bug', 'Account menu']]);
  });

  // docs/specs/013-workspace/workbench-embeds.md: a workbench frame has no app surroundings (no Share, no
  // account), only the chrome and its way out to the full app.
  it('in a workbench, holds the chrome and Open in LiveDoc, no document actions, no account, no appearance', () => {
    renderGroup({
      workbenchOpenHref: '/document/d1',
      appSurroundings: false,
      present: { slideCount: 1, starting: false, onPresent: vi.fn() },
    });
    expect(screen.queryByRole('button', { name: 'Share' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Present' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Account menu' })).toBeNull();
    expect(
      screen
        .getByRole('link', { name: 'Open in LiveDoc (opens in a new tab)' })
        .getAttribute('href'),
    ).toBe('/document/d1');
    expect(parts()[0]).toEqual(['Search', 'Report a Bug', 'Application settings']);
  });

  it('opens Settings on Account in place from the account menu', () => {
    const onOpenAccount = vi.fn();
    renderGroup({ onOpenAccount });
    fireEvent.click(screen.getByRole('button', { name: 'Account menu' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Account' }));
    expect(onOpenAccount).toHaveBeenCalledOnce();
  });
});

// docs/specs/004-interface-design/sizing.md "The editor's toolbars": a document action hides its label on a phone, so
// it turns square there rather than shrinking to its padded glyph under the 24px floor.
describe('the document actions on a phone', () => {
  it('turn square where their label hides', async () => {
    const { TOOLBAR_SQUARE_ON_PHONE } = await import('@/components/chrome/toolbar-surface');
    renderGroup({ present: { slideCount: 2, starting: false, onPresent: vi.fn() } });
    const present = screen.getByRole('button', { name: 'Present' });
    expect(present.className.split(' ')).toEqual(
      expect.arrayContaining(TOOLBAR_SQUARE_ON_PHONE.split(' ')),
    );
  });

  // docs/specs/004-interface-design/share-button.md: Share is an icon button like the chrome's, named by Button Labels.
  it('draws Share as an icon button, named beside its icon only with Button Labels on', () => {
    renderGroup();
    expect(screen.getByRole('button', { name: 'Share' }).textContent).toBe('');
    cleanup();
    renderGroup({ labelled: true });
    expect(screen.getByRole('button', { name: 'Share' }).textContent).toBe('Share');
  });
});

// docs/specs/013-workspace/copy-out.md: Make a Copy is copying out, not drawn while the session may not.
describe('the actions group and copy out', () => {
  it('draws no Make a Copy while the session may not copy out', async () => {
    const { EditorContext } = await import('@/app/document/[id]/EditorContext');
    const value = { can: { copyOut: false } } as unknown as React.ContextType<typeof EditorContext>;
    render(
      <EditorContext.Provider value={value}>
        <ActionsGroup {...base} showShare={false} onMakeCopy={vi.fn()} />
      </EditorContext.Provider>,
    );
    expect(screen.queryByRole('button', { name: 'Copy' })).toBeNull();
  });
});
