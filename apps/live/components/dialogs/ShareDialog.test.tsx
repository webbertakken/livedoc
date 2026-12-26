// @vitest-environment jsdom

// The Share dialog's scope controls (docs/specs/013-workspace/tab-scoped-share-links.md): a new link can be
// scoped to one tab, an existing link can be rescoped, and a scoped link's
// live image always shows its own tab.

import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ShareLink } from '@/lib/api-client';
import { ShareDialog } from './ShareDialog';
import type { ShareDialogProps } from './ShareDialog.types';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

const TABS = [
  { id: 't1', name: 'Pricing' },
  { id: 't2', name: 'Roadmap' },
];

const link = (over: Partial<ShareLink> = {}): ShareLink => ({
  code: 'CODE2345',
  documentId: 'd1',
  role: 'view',
  createdAt: 1,
  expiry: 'never',
  expiresAt: null,
  tabId: null,
  ...over,
});

function renderDialog(over: Partial<ShareDialogProps> = {}) {
  const props: ShareDialogProps = {
    participant: { id: 'me', name: 'Ada', color: '#0ea5e9', status: 'online' },
    links: [],
    sharePasswordSet: false,
    shareUrlFor: (code) => `https://x.test/document/shared?s=${code}`,
    tabs: TABS,
    lockedName: 'Ada',
    onSaveName: vi.fn(),
    onCreateLink: vi.fn(),
    onRevokeLink: vi.fn(),
    onRescopeLink: vi.fn(),
    onExtendLink: vi.fn(),
    onSetPassword: vi.fn(),
    onClose: vi.fn(),
    ...over,
  };
  render(<ShareDialog {...props} />);
  return props;
}

afterEach(() => {
  cleanup();
});

// Finish a row's CSS animation. jsdom has no AnimationEvent, so React listens
// for the prefixed name there (real browsers get the standard one).
function endAnimation(el: Element) {
  act(() => {
    el.dispatchEvent(new Event('webkitAnimationEnd', { bubbles: true }));
  });
}

// share-roles.md "Share links": each role's line in the words of the kinds the pass opens.
describe('ShareDialog role words', () => {
  it('speaks of the tabs the pass opens: a PDF’s words for a PDF, the general words for a mix', () => {
    renderDialog({
      tabs: [
        { id: 't1', name: 'Lease', kind: 'pdf' },
        { id: 't2', name: 'Costs', kind: 'sheet' },
      ],
    });
    expect(screen.getAllByText('Changes everything with you in real time.')).toHaveLength(2);
    fireEvent.change(screen.getByRole('combobox', { name: 'Tabs this link opens' }), {
      target: { value: 't1' },
    });
    expect(screen.getAllByText('Edits pages and reviews with you in real time.')).toHaveLength(2);
    expect(screen.queryByText(/stickies|board/)).toBeNull();
  });
});

describe('ShareDialog scope', () => {
  it('creates an All-tabs link by default', async () => {
    const props = renderDialog();
    fireEvent.click(screen.getByRole('button', { name: /create/i }));
    await vi.waitFor(() => expect(props.onCreateLink).toHaveBeenCalledWith('edit', 'never', null));
  });

  it('creates a link scoped to the tab picked', async () => {
    const props = renderDialog();
    fireEvent.change(screen.getByRole('combobox', { name: 'Tabs this link opens' }), {
      target: { value: 't2' },
    });
    fireEvent.click(screen.getByRole('button', { name: /create/i }));
    await vi.waitFor(() => expect(props.onCreateLink).toHaveBeenCalledWith('edit', 'never', 't2'));
  });

  it('offers All tabs and every tab by name, in bar order', () => {
    renderDialog();
    const options = within(
      screen.getByRole('combobox', { name: 'Tabs this link opens' }),
    ).getAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual(['All tabs', 'Pricing', 'Roadmap']);
  });

  it('hides the scope control on a single-tab document', () => {
    renderDialog({ tabs: [TABS[0]!], links: [link()] });
    expect(screen.queryByRole('combobox', { name: 'Tabs this link opens' })).toBeNull();
    expect(screen.queryByRole('combobox', { name: /Tabs link .* opens/ })).toBeNull();
  });

  it("shows each link's scope and rescopes it", async () => {
    const props = renderDialog({ links: [link({ tabId: 't2' })] });
    const select = screen.getByRole('combobox', { name: 'Tabs link CODE2345 opens' });
    expect((select as HTMLSelectElement).value).toBe('t2');
    fireEvent.change(select, { target: { value: '' } });
    await vi.waitFor(() => expect(props.onRescopeLink).toHaveBeenCalledWith('CODE2345', null));
  });

  it("gives a scoped link's live image no tab picker: it is always its tab", () => {
    renderDialog({ links: [link({ tabId: 't2' })] });
    fireEvent.click(screen.getByRole('button', { name: /live image/i }));
    expect(screen.queryByText('Tab', { selector: 'label' })).toBeNull();
  });
});

// The pass redesign (docs/specs/007-editor/live-app.md "Share dialog").
describe('ShareDialog passes', () => {
  it('issues a view pass from the Viewer card and copies it', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    const created = link({ code: 'NEW23456', role: 'view' });
    const props = renderDialog({ onCreateLink: vi.fn().mockResolvedValue(created) });
    fireEvent.click(screen.getByRole('radio', { name: /Viewer/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Create Pass' }));
    await vi.waitFor(() => expect(props.onCreateLink).toHaveBeenCalledWith('view', 'never', null));
    await vi.waitFor(() =>
      expect(writeText).toHaveBeenCalledWith('https://x.test/document/shared?s=NEW23456'),
    );
  });

  // docs/specs/013-workspace/share-roles.md: three cards, Editor first; arrows wrap, Home and End reach the ends.
  it('offers Editor, Participant and Viewer, and issues a Participant pass', async () => {
    const created = link({ code: 'NEW23456', role: 'participate' });
    const props = renderDialog({ onCreateLink: vi.fn().mockResolvedValue(created) });
    const cards = screen.getAllByRole('radio').filter((r) => r.hasAttribute('data-role'));
    expect(cards.map((c) => c.getAttribute('data-role'))).toEqual(['edit', 'participate', 'view']);
    const editor = cards[0]!;
    fireEvent.keyDown(editor, { key: 'ArrowRight' });
    expect(cards[1]!.getAttribute('aria-checked')).toBe('true');
    fireEvent.keyDown(cards[1]!, { key: 'End' });
    expect(cards[2]!.getAttribute('aria-checked')).toBe('true');
    fireEvent.keyDown(cards[2]!, { key: 'ArrowRight' });
    expect(editor.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByRole('radio', { name: /Participant/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Create Pass' }));
    await vi.waitFor(() =>
      expect(props.onCreateLink).toHaveBeenCalledWith('participate', 'never', null),
    );
  });

  it('issues the pass with the lifetime picked on the Valid control', async () => {
    const props = renderDialog();
    const forever = screen.getByRole('radio', { name: 'Forever' });
    expect(forever.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByRole('radio', { name: '1 month' }));
    fireEvent.click(screen.getByRole('button', { name: /Create Pass/ }));
    await vi.waitFor(() => expect(props.onCreateLink).toHaveBeenCalledWith('edit', 'month', null));
  });

  it('confirms before revoking a pass', async () => {
    const props = renderDialog({ links: [link()] });
    fireEvent.click(screen.getByRole('button', { name: 'Revoke link' }));
    expect(props.onRevokeLink).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(props.onRevokeLink).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Revoke link' }));
    fireEvent.click(screen.getByRole('button', { name: 'Revoke' }));
    // The pass closes its space first; the revoke waits for that close.
    const row = screen.getByLabelText('View pass link').closest('li')!;
    expect(row.className).toContain('animate-row-close');
    expect(props.onRevokeLink).not.toHaveBeenCalled();
    endAnimation(row);
    await vi.waitFor(() => expect(props.onRevokeLink).toHaveBeenCalledWith('CODE2345'));
  });

  it('copies a pass from the button inside its link field', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    renderDialog({ links: [link()] });
    fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));
    await vi.waitFor(() =>
      expect(writeText).toHaveBeenCalledWith('https://x.test/document/shared?s=CODE2345'),
    );
    await vi.waitFor(() => expect(screen.getByRole('button', { name: 'Copied' })).toBeTruthy());
  });

  it('opens a pass back up when its revoke fails', async () => {
    // The handler resolves but the link stays in the list (the failure path).
    const props = renderDialog({
      links: [link()],
      onRevokeLink: vi.fn().mockResolvedValue(undefined),
    });
    fireEvent.click(screen.getByRole('button', { name: 'Revoke link' }));
    fireEvent.click(screen.getByRole('button', { name: 'Revoke' }));
    const row = screen.getByLabelText('View pass link').closest('li')!;
    endAnimation(row);
    await vi.waitFor(() => expect(props.onRevokeLink).toHaveBeenCalled());
    await vi.waitFor(() => expect(row.className).toContain('animate-row-open'));
  });

  it('says the document is private until a pass is live', () => {
    renderDialog();
    expect(screen.getByRole('status').textContent).toMatch(/Private: only you can open it/);
    cleanup();
    renderDialog({ links: [link()], sharePasswordSet: true });
    expect(screen.getByRole('status').textContent).toMatch(
      /anyone holding the pass can get in, with the password/,
    );
  });

  it('lists an expired pass under Expired with Extend', () => {
    renderDialog({ links: [link({ expiry: 'week', expiresAt: 5 })] });
    // The caption reads "Expired" with its count in a badge.
    expect(document.getElementById('share-expired-heading')?.textContent).toBe('Expired1');
    expect(screen.getByRole('button', { name: 'Extend 1 week' })).toBeTruthy();
  });

  it('reveals the password field behind the switch, and removes a saved one when switched off', async () => {
    const onSetPassword = vi.fn().mockResolvedValue(null);
    renderDialog({ onSetPassword });
    expect(screen.queryByLabelText('Share password')).toBeNull();
    fireEvent.click(screen.getByRole('switch', { name: /Password Protection/ }));
    expect(screen.getByLabelText('Share password')).toBeTruthy();
    cleanup();
    renderDialog({ onSetPassword, sharePasswordSet: true });
    fireEvent.click(screen.getByRole('switch', { name: /Password Protection/ }));
    await vi.waitFor(() => expect(onSetPassword).toHaveBeenCalledWith(null));
  });

  it("saves a guest's edited name when the dialog closes", async () => {
    const props = renderDialog({ lockedName: null });
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Grace' } });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await vi.waitFor(() => expect(props.onSaveName).toHaveBeenCalledWith('Grace'));
    expect(props.onClose).toHaveBeenCalled();
  });
});

// docs/specs/007-editor/live-app.md; review.md "What a Viewer receives": a Viewer's pass on a text document says what
// its browser may still hold.
describe('ShareDialog, a Viewer pass on a text document', () => {
  const LIMIT =
    'People who can view may be able to see the text of pending suggestions with developer tools.';
  const tabs = [
    { id: 't1', name: 'Pricing' },
    { id: 't2', name: 'Report', kind: 'text-document' },
  ];

  it('says the stated limit only while Viewer is chosen and the pass opens a text document', () => {
    renderDialog({ tabs });
    expect(screen.queryByText(LIMIT)).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: /Viewer/ }));
    expect(screen.getByText(LIMIT)).toBeTruthy();
    // A pass that opens only the canvas tab holds no text document.
    fireEvent.change(screen.getByLabelText('Tabs this link opens'), { target: { value: 't1' } });
    expect(screen.queryByText(LIMIT)).toBeNull();
    fireEvent.change(screen.getByLabelText('Tabs this link opens'), { target: { value: 't2' } });
    expect(screen.getByText(LIMIT)).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: /Participant/ }));
    expect(screen.queryByText(LIMIT)).toBeNull();
  });

  it('says nothing of it on a document without a text document', () => {
    renderDialog();
    fireEvent.click(screen.getByRole('radio', { name: /Viewer/ }));
    expect(screen.queryByText(LIMIT)).toBeNull();
  });
});

// docs/specs/006-document/layers.md "Who takes a hidden layer": what a link's holder may still find is said as it is made.
describe('ShareDialog, a pass on a document with a hidden layer', () => {
  const LIMIT =
    "Hidden layers are hidden, not secret: people who can't edit may still find them with developer tools.";
  const tabs = [
    { id: 't1', name: 'Pricing' },
    { id: 't2', name: 'Plan', hiddenContent: true },
  ];

  it('says so for a Viewer and a Participant, while the pass opens that tab', () => {
    renderDialog({ tabs });
    expect(screen.queryByText(LIMIT)).toBeNull();
    for (const role of [/Viewer/, /Participant/]) {
      fireEvent.click(screen.getByRole('radio', { name: role }));
      expect(screen.getByText(LIMIT)).toBeTruthy();
    }
    fireEvent.change(screen.getByLabelText('Tabs this link opens'), { target: { value: 't1' } });
    expect(screen.queryByText(LIMIT)).toBeNull();
  });
});
