// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useRef } from 'react';
import type { AccessLevel } from '@livedoc/api-schema';
import type { Participant } from '@/lib/identity';
import { copiesOut, type OfficeActions, type OfficeCatalogue } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';
import { TEXT_DOCUMENT_SHORTCUTS } from '@/lib/text-document/text-document-shortcuts';
import type { OfficeChrome } from './office-chrome';
import type { OfficeSaveStatus } from './office-save-status';
import { OfficeTitleRow } from './OfficeTitleRow';
import type { OfficeProposals } from '@/lib/office/office-mode';
import { publishTourOffer, resetTourOffersForTests } from '@/components/tour/tour-offer';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/components/chrome/AuthControls', () => ({
  AuthControls: ({ onOpenAccount }: { onOpenAccount: () => void }) => (
    <button type="button" onClick={onOpenAccount}>
      Account
    </button>
  ),
}));

const CATALOGUE: OfficeCatalogue = [
  {
    id: 'file',
    label: 'File',
    entries: [
      { kind: 'item', id: 'rename', label: 'Rename', level: 'edit', status: 'built' },
      { kind: 'item', id: 'move', label: 'Move', level: 'edit', status: 'built' },
      {
        kind: 'item',
        id: 'move-to-trash',
        label: 'Move to trash',
        level: 'edit',
        status: 'built',
      },
      { kind: 'item', id: 'make-a-copy', label: 'Make a copy', level: 'view', status: 'built' },
      {
        kind: 'item',
        id: 'share-with-others',
        label: 'Share with others',
        level: 'edit',
        status: 'built',
      },
      { kind: 'item', id: 'copy-link', label: 'Copy link', level: 'edit', status: 'built' },
      {
        kind: 'item',
        id: 'convert-to-word',
        label: 'Convert to Word format',
        level: 'edit',
        status: 'built',
      },
    ],
  },
];

const person = (id: string, name: string): Participant => ({
  id,
  name,
  color: '#0f766e',
  status: 'online',
});

function chromeOf(over: Partial<OfficeChrome> = {}): OfficeChrome {
  return {
    back: { kind: 'explorer' },
    rename: vi.fn(),
    renameNonce: 0,
    star: { starred: false, onToggle: vi.fn() },
    move: vi.fn(),
    share: { shareable: false, onOpen: vi.fn() },
    makeCopy: null,
    copy: null,
    copyFolderId: null,
    copyOut: true,
    onOpenSettings: vi.fn(),
    onOpenAccount: vi.fn(),
    people: [],
    onOpenTab: vi.fn(),
    trash: null,
    facts: {
      owner: { you: true },
      location: { place: 'mine', folders: [] },
      createdAt: null,
      savedAt: null,
    },
    ...over,
  };
}

function Row({
  chrome,
  level = 'edit',
  onFollow,
  actions = {},
  commentHistoryItem,
  tourOffer = false,
  proposals = null,
  formatItem,
  peopleDoing = null,
}: {
  peopleDoing?: ReadonlyMap<string, string> | null;
  formatItem?: string;
  tourOffer?: boolean;
  chrome: OfficeChrome | null;
  proposals?: OfficeProposals | null;
  level?: AccessLevel;
  onFollow?: (id: string) => boolean;
  actions?: OfficeActions;
  commentHistoryItem?: string;
}) {
  const root = useRef<HTMLDivElement | null>(null);
  return (
    <div ref={root}>
      <OfficeTitleRow
        name="Minutes"
        format=".ODT"
        formatTitle="OpenDocument format"
        problem={null}
        catalogue={CATALOGUE}
        level={level}
        actions={actions}
        commentHistoryItem={commentHistoryItem}
        tourOffer={tourOffer}
        shortcuts={TEXT_DOCUMENT_SHORTCUTS}
        keyScope={root}
        telemetryKind="TextDocument"
        chrome={chrome}
        tabId="t1"
        onFollow={onFollow}
        peopleDoing={peopleDoing}
        proposals={proposals}
        formatItem={formatItem}
      />
    </div>
  );
}

const openFile = () =>
  fireEvent.click(within(screen.getByRole('menubar')).getByRole('menuitem', { name: 'File' }));

// docs/specs/034-text-documents/editing-surface.md "The title row"; office-shell.md "Title row".
describe('OfficeTitleRow, the document parts', () => {
  // editing-surface.md "The title row": the format's pill opens File > Convert for whoever may convert.
  it('opens File > Convert from the format pill for whoever may convert, and is a label for anyone else', () => {
    const run = vi.fn();
    const { unmount } = render(
      <Row
        chrome={chromeOf()}
        formatItem="convert-to-word"
        actions={{ 'convert-to-word': { run } }}
      />,
    );
    fireEvent.click(
      screen.getByRole('button', { name: '.ODT, OpenDocument format: Convert to Word format' }),
    );
    expect(run).toHaveBeenCalledOnce();
    unmount();
    for (const props of [
      { level: 'view' as const, actions: { 'convert-to-word': { run } } },
      { actions: {} },
      { actions: { 'convert-to-word': { run, disabled: true } } },
      { actions: { 'convert-to-word': { run } }, formatItem: undefined },
    ]) {
      const { unmount: gone } = render(
        <Row chrome={chromeOf()} formatItem="convert-to-word" {...props} />,
      );
      expect(screen.queryByRole('button', { name: /OpenDocument format/ })).toBeNull();
      expect(screen.getByRole('img', { name: 'OpenDocument format' }).textContent).toBe('.ODT');
      gone();
    }
  });

  // office-shell.md "Title row": the canvas editor's Back, caret and mark.
  it('draws Back to the Explorer, caret and mark, the name field, star and move', () => {
    render(<Row chrome={chromeOf()} />);
    const back = screen.getByRole('link', { name: 'Back to the Explorer' });
    expect(back.getAttribute('href')).toContain('explorer');
    expect(back.querySelector('[data-back-caret]')).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'Rename' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Star' }).getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByRole('button', { name: 'Move' })).toBeTruthy();
  });

  it('stars, saying Starred once starred', () => {
    const chrome = chromeOf({ star: { starred: true, onToggle: vi.fn() } });
    render(<Row chrome={chrome} />);
    const star = screen.getByRole('button', { name: 'Starred' });
    expect(star.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(star);
    expect(chrome.star!.onToggle).toHaveBeenCalledOnce();
    expect(track).toHaveBeenCalledWith('UI', 'Toggled', 'TextDocumentStar');
  });

  it('opens the folder picker from Move and from File > Move', () => {
    const chrome = chromeOf();
    render(<Row chrome={chrome} />);
    fireEvent.click(screen.getByRole('button', { name: 'Move' }));
    openFile();
    fireEvent.click(within(screen.getByRole('menu')).getByRole('menuitem', { name: /Move/ }));
    expect(chrome.move).toHaveBeenCalledTimes(2);
    expect(track).toHaveBeenCalledWith('UI', 'Opened', 'TextDocumentMove');
  });

  // files-and-print.md "Trash": the same delete as everywhere, drawn only for whoever may delete the document.
  it('moves the document to the trash from File > Move to trash', () => {
    const trash = vi.fn<() => void>();
    render(<Row chrome={chromeOf({ trash })} />);
    openFile();
    fireEvent.click(
      within(screen.getByRole('menu')).getByRole('menuitem', { name: /Move to trash/ }),
    );
    expect(trash).toHaveBeenCalledOnce();
  });

  it('leaves Move to trash out for one who may not delete the document', () => {
    render(<Row chrome={chromeOf({ trash: null })} />);
    openFile();
    expect(
      within(screen.getByRole('menu')).queryByRole('menuitem', { name: /Move to trash/ }),
    ).toBeNull();
  });

  // files-and-print.md "Make a copy": File > Make a copy opens the Copy document dialog where the kind asks first.
  it('opens the Copy document dialog from File > Make a copy, and draws no item where none opens', () => {
    const copy = vi.fn<() => void>();
    render(<Row chrome={chromeOf({ copy })} />);
    openFile();
    fireEvent.click(
      within(screen.getByRole('menu')).getByRole('menuitem', { name: /Make a copy/ }),
    );
    expect(copy).toHaveBeenCalledOnce();
    cleanup();
    render(<Row chrome={chromeOf()} />);
    openFile();
    expect(
      within(screen.getByRole('menu')).queryByRole('menuitem', { name: /Make a copy/ }),
    ).toBeNull();
  });

  it('puts the focus in the name from File > Rename', () => {
    render(<Row chrome={chromeOf()} />);
    openFile();
    fireEvent.click(within(screen.getByRole('menu')).getByRole('menuitem', { name: /Rename/ }));
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Rename' }));
  });

  it('shows Share, with its lock while private, and opens the share dialog from it and the File menu', () => {
    const chrome = chromeOf();
    render(<Row chrome={chrome} />);
    const share = screen.getByRole('button', { name: 'Share' });
    expect(share.querySelector('svg')).toBeTruthy();
    fireEvent.click(share);
    openFile();
    fireEvent.click(
      within(screen.getByRole('menu')).getByRole('menuitem', { name: /Share with others/ }),
    );
    expect(chrome.share!.onOpen).toHaveBeenCalledTimes(2);
  });

  // reading-surface.md "File": Share > Copy link, the shell's for who may share.
  it('copies the document’s address from File > Copy link, for who may share alone', () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    render(<Row chrome={chromeOf()} />);
    openFile();
    fireEvent.click(within(screen.getByRole('menu')).getByRole('menuitem', { name: /Copy link/ }));
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}${window.location.pathname}`);
    cleanup();
    render(<Row chrome={chromeOf({ share: null })} />);
    openFile();
    expect(
      within(screen.getByRole('menu')).queryByRole('menuitem', { name: /Copy link/ }),
    ).toBeNull();
    vi.unstubAllGlobals();
  });

  it("shows Make a copy in Share's place for one who may not share, and leaves their File menu without them", () => {
    const run = vi.fn();
    render(
      <Row
        chrome={chromeOf({
          rename: null,
          move: null,
          share: null,
          makeCopy: { copying: false, run },
        })}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Share' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Move' })).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Make a copy' }));
    expect(run).toHaveBeenCalledOnce();
    // Nothing of File is theirs here, so File is not drawn.
    expect(
      within(screen.getByRole('menubar')).queryByRole('menuitem', { name: 'File' }),
    ).toBeNull();
  });

  it('opens and closes the comments panel from Comment history, pressed while it is open', () => {
    const run = vi.fn();
    const { rerender } = render(
      <Row
        chrome={chromeOf()}
        commentHistoryItem="open-comment-history"
        actions={{ 'open-comment-history': { run, checked: false } }}
      />,
    );
    const button = screen.getByRole('button', { name: 'Open comment history' });
    expect(button.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(button);
    expect(run).toHaveBeenCalledOnce();
    rerender(
      <Row
        chrome={chromeOf()}
        commentHistoryItem="open-comment-history"
        actions={{ 'open-comment-history': { run, checked: true } }}
      />,
    );
    expect(
      screen.getByRole('button', { name: 'Open comment history' }).getAttribute('aria-pressed'),
    ).toBe('true');
  });

  // docs/specs/029-sheets/spreadsheet-tour.md "Where it appears", D516: a kind with a tour of its own leads its actions
  // with the Start Tour button, drawn only while a tour is on offer.
  it("leads a touring kind's actions with the Start Tour button while a tour is on offer", () => {
    const start = vi.fn();
    act(() =>
      publishTourOffer('spreadsheet', { id: 'spreadsheet', name: 'Spreadsheets', rank: 1, start }),
    );
    try {
      const { rerender } = render(<Row chrome={chromeOf()} />);
      expect(screen.queryByRole('button', { name: 'Start Spreadsheets Tour' })).toBeNull();
      rerender(<Row chrome={chromeOf()} tourOffer />);
      fireEvent.click(screen.getByRole('button', { name: 'Start Spreadsheets Tour' }));
      expect(start).toHaveBeenCalledOnce();
      act(() => publishTourOffer('spreadsheet', null));
      expect(screen.queryByRole('button', { name: 'Start Spreadsheets Tour' })).toBeNull();
    } finally {
      resetTourOffersForTests();
    }
  });

  it('draws no Comment history where nothing opens the panel', () => {
    render(<Row chrome={chromeOf()} commentHistoryItem="open-comment-history" />);
    expect(screen.queryByRole('button', { name: 'Open comment history' })).toBeNull();
  });

  it("opens LiveDoc's settings and the account", () => {
    const chrome = chromeOf();
    render(<Row chrome={chrome} />);
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    fireEvent.click(screen.getByRole('button', { name: 'Account' }));
    expect(chrome.onOpenSettings).toHaveBeenCalledOnce();
    expect(chrome.onOpenAccount).toHaveBeenCalledOnce();
  });

  it('shows four people, then a count opening the rest', () => {
    const people = ['Ada', 'Ben', 'Cy', 'Dee', 'Eve', 'Fay'].map((n, i) => ({
      participant: person(`p${i}`, n),
      tabId: 't1',
    }));
    render(<Row chrome={chromeOf({ people })} />);
    const group = screen.getByRole('group', { name: 'People here' });
    expect(within(group).getByRole('button', { name: 'Ada' })).toBeTruthy();
    expect(within(group).getByRole('button', { name: 'Dee' })).toBeTruthy();
    expect(within(group).queryByRole('button', { name: 'Eve' })).toBeNull();
    fireEvent.click(within(group).getByRole('button', { name: '2 more people' }));
    expect(within(group).getByRole('button', { name: /Fay/ })).toBeTruthy();
  });

  // docs/specs/035-pdf-documents/editing-modes.md "What the others see": "Ada, editing".
  it('names what a person on this tab is doing after their name, and nothing for one elsewhere', () => {
    const people = [
      { participant: person('a', 'Ada'), tabId: 't1' },
      { participant: person('b', 'Ben'), tabId: 't2' },
      { participant: person('c', 'Cy'), tabId: 't1' },
    ];
    const doing = new Map([
      ['a', 'editing'],
      ['b', 'reviewing'],
    ]);
    render(<Row chrome={chromeOf({ people })} peopleDoing={doing} />);
    const group = screen.getByRole('group', { name: 'People here' });
    expect(within(group).getByRole('button', { name: 'Ada, editing' })).toBeTruthy();
    expect(within(group).getByRole('button', { name: 'Ben' })).toBeTruthy();
    expect(within(group).getByRole('button', { name: 'Cy' })).toBeTruthy();
  });

  it('follows a person here to their caret, and one elsewhere to their tab', () => {
    const onFollow = vi.fn(() => true);
    const chrome = chromeOf({
      people: [
        { participant: person('a', 'Ada'), tabId: 't1' },
        { participant: person('b', 'Ben'), tabId: 't2' },
      ],
    });
    render(<Row chrome={chrome} onFollow={onFollow} />);
    fireEvent.click(screen.getByRole('button', { name: 'Ada' }));
    expect(onFollow).toHaveBeenCalledWith('a');
    fireEvent.click(screen.getByRole('button', { name: 'Ben' }));
    expect(chrome.onOpenTab).toHaveBeenCalledWith('t2');
    expect(track).toHaveBeenCalledWith('UI', 'Used', 'TextDocumentFollow');
  });

  it('goes Back as the canvas editor does in either workbench frame', () => {
    const back = vi.fn<() => void>();
    const { unmount } = render(
      <Row chrome={chromeOf({ back: { kind: 'frame', back, backTitle: 'Roadmap' } })} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(back).toHaveBeenCalledTimes(1);
    unmount();
    render(<Row chrome={chromeOf({ back: { kind: 'explorer', newTab: true } })} />);
    const link = screen.getByRole('link', { name: 'Back to the Explorer (opens in a new tab)' });
    expect(link.getAttribute('target')).toBe('_blank');
  });

  it('draws the name as text and none of the document parts outside the editor page', () => {
    render(<Row chrome={null} />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Minutes');
    expect(screen.queryByRole('button', { name: 'Share' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Back to the Explorer' })).toBeNull();
  });
});

describe('OfficeTitleRow, the save status', () => {
  afterEach(() => {
    vi.useRealTimers();
  });
  const fixed = (status: OfficeSaveStatus) => ({ get: () => status, subscribe: () => () => {} });

  it('shows the status the kind reports, and none when it reports none', () => {
    const root = { current: null };
    const props = {
      name: 'Minutes',
      format: '.ODT',
      formatTitle: 'OpenDocument format',
      problem: null,
      catalogue: CATALOGUE,
      level: 'edit' as const,
      actions: {},
      shortcuts: TEXT_DOCUMENT_SHORTCUTS,
      keyScope: root,
    };
    const { rerender } = render(<OfficeTitleRow {...props} saveStatus={fixed('saving')} />);
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeTruthy();
    rerender(<OfficeTitleRow {...props} saveStatus={null} />);
    expect(document.querySelector('[data-save-status]')).toBeNull();
  });

  it('follows its source where it is drawn, after the frame the change happens in', () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame'],
    });
    const root = { current: null };
    let status: OfficeSaveStatus | null = 'saved';
    const listeners = new Set<() => void>();
    const source = {
      get: () => status,
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    };
    render(
      <OfficeTitleRow
        name="Minutes"
        format=".ODT"
        formatTitle="OpenDocument format"
        problem={null}
        catalogue={CATALOGUE}
        level="edit"
        actions={{}}
        shortcuts={TEXT_DOCUMENT_SHORTCUTS}
        keyScope={root}
        saveStatus={source}
      />,
    );
    expect(screen.getByRole('button', { name: 'All changes saved' })).toBeTruthy();
    act(() => {
      status = 'saving';
      for (const listener of listeners) listener();
      vi.advanceTimersToNextFrame();
    });
    expect(screen.getByRole('button', { name: 'All changes saved' })).toBeTruthy();
    act(() => {
      vi.runOnlyPendingTimers();
    });
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeTruthy();
    act(() => {
      status = null;
      for (const listener of listeners) listener();
      vi.runAllTimers();
    });
    expect(document.querySelector('[data-save-status]')).toBeNull();
  });
});

// docs/specs/029-sheets/files-and-print.md "A file sent in parts": what is under way is said as a status.
describe('OfficeTitleRow, the notice', () => {
  it('says a notice as a status, and nothing without one', () => {
    const root = { current: null };
    const props = {
      name: 'Budget',
      format: '.XLSX',
      formatTitle: 'Excel format',
      problem: null,
      catalogue: CATALOGUE,
      level: 'view' as const,
      actions: {},
      shortcuts: TEXT_DOCUMENT_SHORTCUTS,
      keyScope: root,
    };
    const { rerender } = render(<OfficeTitleRow {...props} notice="Opening “Q3”… 40%" />);
    expect(screen.getByRole('status').textContent).toBe('Opening “Q3”… 40%');
    rerender(<OfficeTitleRow {...props} />);
    expect(screen.queryByRole('status')).toBeNull();
  });
});

// docs/specs/004-interface-design/office-shell.md "Shortcut layer": keys the kind's surface hears itself pass on.
describe('OfficeTitleRow, the shortcut layer', () => {
  it("leaves the surface's keys alone, its items' and its own ids' alike, and runs a built row", () => {
    const undo = vi.fn();
    const own = vi.fn();
    const keep = vi.fn();
    const keys = (pc: string) => ({ pc, mac: pc, chromeos: pc });
    function Surface() {
      const root = useRef<HTMLDivElement | null>(null);
      return (
        <div ref={root} data-testid="surface">
          <OfficeTitleRow
            name="Budget"
            format=".ODS"
            formatTitle="OpenDocument format"
            problem={null}
            catalogue={[
              {
                id: 'edit',
                label: 'Edit',
                entries: [
                  {
                    kind: 'item',
                    id: 'undo',
                    label: 'Undo',
                    level: 'edit',
                    status: 'built',
                    shortcut: 'undo',
                  },
                ],
              },
            ]}
            level="edit"
            actions={{ undo: { run: undo }, own: { run: own }, keep: { run: keep } }}
            shortcuts={[
              { id: 'undo', group: 'G', action: 'Undo', keys: keys('Ctrl+Z'), status: 'surface' },
              { id: 'own', group: 'G', action: 'Own', keys: keys('Ctrl+J'), status: 'surface' },
              { id: 'keep', group: 'G', action: 'Keep', keys: keys('Ctrl+K'), status: 'built' },
            ]}
            keyScope={root}
          />
        </div>
      );
    }
    render(<Surface />);
    const surface = screen.getByTestId('surface');
    const press = (code: string) =>
      fireEvent.keyDown(surface, { code, key: code.slice(3).toLowerCase(), ctrlKey: true });
    expect(press('KeyZ')).toBe(true);
    expect(press('KeyJ')).toBe(true);
    expect(press('KeyK')).toBe(false);
    expect(undo).not.toHaveBeenCalled();
    expect(own).not.toHaveBeenCalled();
    expect(keep).toHaveBeenCalledTimes(1);
  });
});

// docs/specs/004-interface-design/office-shell.md "Title row": a bare title row, the name line and one button to leave.
describe('OfficeTitleRow, bare', () => {
  function Bare({ onLeave, bare }: { onLeave: () => void; bare: boolean }) {
    const root = useRef<HTMLDivElement | null>(null);
    return (
      <div ref={root} data-testid="surface">
        <OfficeTitleRow
          name="Minutes"
          format="PDF"
          formatTitle="PDF"
          problem={null}
          catalogue={CATALOGUE}
          level="edit"
          actions={{}}
          shortcuts={TEXT_DOCUMENT_SHORTCUTS}
          keyScope={root}
          toolbar={[
            {
              id: 'g',
              label: 'Group',
              controls: [
                {
                  id: 'rename',
                  label: 'Rename',
                  level: 'edit',
                  status: 'comingSoon',
                  look: { kind: 'text', text: 'Rename', width: 60 },
                },
              ],
            },
          ]}
          bare={bare ? { leave: 'Leave read mode', onLeave } : null}
        />
      </div>
    );
  }

  it('hides the menu bar and the toolbar, and leaves by its one button', () => {
    const onLeave = vi.fn();
    const { rerender } = render(<Bare onLeave={onLeave} bare={false} />);
    expect(screen.getByRole('menubar')).toBeTruthy();
    expect(screen.getByRole('toolbar')).toBeTruthy();
    rerender(<Bare onLeave={onLeave} bare />);
    expect(screen.queryByRole('menubar')).toBeNull();
    expect(screen.queryByRole('toolbar')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Leave read mode' }));
    expect(onLeave).toHaveBeenCalledTimes(1);
  });

  it('opens no menu by its access key, where there is no menu bar to open it in', () => {
    render(<Bare onLeave={vi.fn()} bare />);
    fireEvent.keyDown(screen.getByTestId('surface'), { code: 'KeyF', key: 'f', altKey: true });
    expect(screen.queryByRole('menu')).toBeNull();
  });
});

// office-shell.md "Modes": a mode drawn above the session's level runs above it only what a proposal can carry.
describe('OfficeTitleRow, a mode drawn above the session', () => {
  it('dims what is above the session 19s level and no proposal, and runs a proposal', () => {
    const move = vi.fn();
    const share = vi.fn();
    render(
      <Row
        chrome={chromeOf({ move, share: { shareable: false, onOpen: share } })}
        proposals={{ below: 'participate', runs: new Set(['share-with-others']) }}
      />,
    );
    openFile();
    const menu = within(screen.getByRole('menu'));
    const moveItem = menu.getByRole('menuitem', { name: /Move/ });
    expect(moveItem.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(moveItem);
    expect(move).not.toHaveBeenCalled();
    fireEvent.click(menu.getByRole('menuitem', { name: /Share with others/ }));
    expect(share).toHaveBeenCalledOnce();
  });
});

// docs/specs/034-text-documents/editing-surface.md "Compact and full screen": Hide the menus folds the title row and the
// menu bar away, the toolbar staying; the tool finder shows the row while it is open.
describe('OfficeTitleRow, compact', () => {
  function Compact({ compact, hide = () => {} }: { compact: boolean; hide?: () => void }) {
    const root = useRef<HTMLDivElement | null>(null);
    return (
      <div ref={root} data-testid="surface">
        <OfficeTitleRow
          name="Minutes"
          format=".ODT"
          formatTitle="OpenDocument format"
          problem={null}
          catalogue={CATALOGUE}
          level="edit"
          actions={{ undo: { run: () => {} }, 'hide-the-menus': { run: hide, checked: compact } }}
          shortcuts={TEXT_DOCUMENT_SHORTCUTS}
          keyScope={root}
          toolbar={[
            {
              id: 'g',
              label: 'Group',
              controls: [
                {
                  id: 'undo',
                  label: 'Undo',
                  level: 'edit',
                  status: 'built',
                  look: { kind: 'text', text: 'Undo', width: 60 },
                },
                {
                  id: 'hide-the-menus',
                  label: 'Hide the menus',
                  level: 'view',
                  status: 'built',
                  shortcut: 'hide-the-menus-compact-mode',
                  look: { kind: 'icon', icon: [], toggle: true },
                },
              ],
            },
          ]}
          compact={compact}
        />
      </div>
    );
  }

  it('folds the name and the menu bar away, the toolbar staying', () => {
    const { rerender } = render(<Compact compact={false} />);
    expect(screen.getByRole('menubar')).toBeTruthy();
    rerender(<Compact compact />);
    expect(screen.queryByRole('menubar')).toBeNull();
    expect(screen.queryByRole('textbox', { name: 'Rename' })).toBeNull();
    expect(screen.getByRole('toolbar')).toBeTruthy();
    rerender(<Compact compact={false} />);
    expect(screen.getByRole('menubar')).toBeTruthy();
  });

  it('shows the row while the tool finder is open', () => {
    render(<Compact compact />);
    fireEvent.keyDown(screen.getByTestId('surface'), { code: 'Slash', key: '/', altKey: true });
    expect(screen.getByRole('combobox', { name: 'Search the menus' })).toBeTruthy();
    fireEvent.keyDown(screen.getByRole('combobox', { name: 'Search the menus' }), {
      key: 'Escape',
    });
    expect(screen.queryByRole('menubar')).toBeNull();
  });

  // office-shell.md "Shortcut layer": a built control's shortcut runs it, as an item's does.
  it('runs the chevron by Ctrl+Shift+F, pressed while the menus are hidden', () => {
    const hide = vi.fn();
    render(<Compact compact hide={hide} />);
    expect(
      screen.getByRole('button', { name: 'Hide the menus' }).getAttribute('aria-pressed'),
    ).toBe('true');
    fireEvent.keyDown(screen.getByTestId('surface'), {
      code: 'KeyF',
      key: 'F',
      ctrlKey: true,
      shiftKey: true,
    });
    expect(hide).toHaveBeenCalledOnce();
  });
});

// docs/specs/013-workspace/copy-out.md "How the editor holds it": while the session may not copy out, a marked entry is
// neither drawn nor bound, so Make a copy and Print leave File and Ctrl+P runs nothing.
describe('OfficeTitleRow and copy out', () => {
  function Surface({ copyOut, print }: { copyOut: boolean; print: () => void }) {
    const root = useRef<HTMLDivElement | null>(null);
    return (
      <div ref={root} data-testid="surface">
        <OfficeTitleRow
          name="Minutes"
          format=".ODT"
          formatTitle="OpenDocument format"
          problem={null}
          catalogue={[
            {
              id: 'file',
              label: 'File',
              entries: [
                { kind: 'item', id: 'rename', label: 'Rename', level: 'edit', status: 'built' },
                copiesOut({
                  kind: 'item',
                  id: 'make-a-copy',
                  label: 'Make a copy',
                  level: 'view',
                  status: 'built',
                }),
                copiesOut({
                  kind: 'item',
                  id: 'print',
                  label: 'Print',
                  level: 'view',
                  status: 'built',
                  shortcut: 'print',
                }),
              ],
            },
          ]}
          level="view"
          actions={{ print: { run: print } }}
          shortcuts={TEXT_DOCUMENT_SHORTCUTS}
          keyScope={root}
          chrome={chromeOf({ copyOut, copy: vi.fn() })}
        />
      </div>
    );
  }
  const press = () =>
    fireEvent.keyDown(screen.getByTestId('surface'), { code: 'KeyP', key: 'p', ctrlKey: true });

  it('draws and runs Print and Make a copy while the session may copy out', () => {
    const print = vi.fn();
    render(<Surface copyOut print={print} />);
    openFile();
    const menu = within(screen.getByRole('menu'));
    expect(menu.getByRole('menuitem', { name: /Make a copy/ })).toBeTruthy();
    expect(menu.getByRole('menuitem', { name: /Print/ })).toBeTruthy();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    press();
    expect(print).toHaveBeenCalledOnce();
  });

  it('draws neither and runs nothing on Ctrl+P while it may not', () => {
    const print = vi.fn();
    render(<Surface copyOut={false} print={print} />);
    // File keeps nothing a Viewer may do here, so it is not drawn at all.
    expect(
      within(screen.getByRole('menubar')).queryByRole('menuitem', { name: 'File' }),
    ).toBeNull();
    press();
    expect(print).not.toHaveBeenCalled();
  });
});
