// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PageName, PageText, PdfLiveChanges } from '@livedoc/pdf-documents';
import { ADDRESSES_CUT, NO_ADDRESSES } from '@/components/pdf-document/PdfAddressLinksDialog';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { CREATE_ADDRESS_LINKS } from './pdf-menus';
import type { PdfAddressEdits } from './pdf-address-links';
import {
  ADDRESS_LINKS_FAILED,
  usePdfAddressLinks,
  type PdfAddressLinksWrite,
} from './usePdfAddressLinks';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

// objects.md "Links": Create links from addresses; "Telemetry and observability".
afterEach(() => vi.clearAllMocks());

const PAGES = [
  { name: PageName.ofObject(4), label: null, width: 612, height: 792 },
  { name: PageName.ofObject(9), label: 'ii', width: 612, height: 792 },
];
const onProblem = vi.fn<(problem: string) => void>();
const NO_EDITS: PdfAddressEdits = { added: new Map(), removed: new Set() };

/** A page holding `text` on one line from x 72, y 700, each character 6 points wide and 8 tall. */
function textOf(text: string): PageText {
  const boxes = [...text].flatMap((_c, at) => [72 + 6 * at, 700, 78 + 6 * at, 708]);
  return PageText.of(
    [...text].map((c) => c.codePointAt(0)!),
    boxes,
  );
}

function Harness({ live, offered }: { live: PdfAddressLinksWrite; offered: boolean }) {
  const { actions, dialog } = usePdfAddressLinks(live, offered, NO_EDITS, onProblem);
  const action = actions[CREATE_ADDRESS_LINKS];
  return (
    <>
      {action ? (
        <button type="button" onClick={action.run}>
          Create from the menu
        </button>
      ) : null}
      {dialog}
    </>
  );
}

function setUp(texts: readonly (PageText | null)[], offered = true) {
  const doc = PdfLiveChanges.load();
  const steps: string[] = [];
  let release: () => void = () => {};
  const held = new Promise<void>((done) => (release = done));
  const live: PdfAddressLinksWrite = {
    engine: {
      // Page two is read once the test lets it.
      pageText: vi.fn(async (index: number) => {
        if (index === 1) await held;
        return texts[index] ?? null;
      }),
      links: vi.fn(async () => []),
      pageMatrix: vi.fn(async () => [1, 0, 0, -1, 0, 792] as const),
    },
    pages: PAGES,
    binding: { doc },
    undo: {
      step: (place, act) => {
        steps.push(place.page);
        return act();
      },
    },
  };
  render(<Harness live={live} offered={offered} />);
  return { doc, steps, release, live };
}

const settle = () => act(async () => {});
const disabled = (name: string) =>
  screen.getByRole<HTMLButtonElement>('button', { name }).disabled;

describe('Create links from addresses', () => {
  it('is offered in Editing to an Editor alone', () => {
    setUp([], false);
    expect(screen.queryByRole('button', { name: 'Create from the menu' })).toBeNull();
  });

  it('says which page it reads, lists every address checked, and links those checked, one step', async () => {
    const { doc, steps, release } = setUp([
      textOf('see https://one.example and ada@example.com'),
      textOf('www.two.example'),
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Create from the menu' }));
    await settle();
    expect(screen.getByRole('status').textContent).toBe('Reading page 2 of 2…');
    expect(disabled('Create links')).toBe(true);
    release();
    await settle();
    const boxes = screen.getAllByRole('checkbox');
    expect(boxes.map((box) => (box as HTMLInputElement).checked)).toEqual([true, true, true]);
    expect(screen.getByText('Page ii')).toBeTruthy();
    expect(debugLog).toHaveBeenCalledWith(
      '[pdf] addresses-found count=3 pages=2 unread=0 cut=false',
    );

    // Select none dims Create; one checked again creates one link.
    fireEvent.click(screen.getByRole('button', { name: 'Select none' }));
    expect(disabled('Create 0 links')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Select all' }));
    fireEvent.click(screen.getByRole('checkbox', { name: /ada@example\.com/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Create 2 links' }));
    await settle();
    expect(screen.queryByRole('dialog')).toBeNull();
    const added = PdfLiveChanges.addedLinks(doc);
    expect(added.map((link) => link.to)).toEqual(
      expect.arrayContaining([
        { address: 'https://one.example/' },
        { address: 'https://www.two.example/' },
      ]),
    );
    expect(added).toHaveLength(2);
    expect(steps).toEqual([PAGES[0]!.name]);
    expect(track).toHaveBeenCalledWith('Pdf', 'Added', 'AddressLinks');
    expect(debugLog).toHaveBeenCalledWith('[pdf] address-links-added count=2 links=2');
  });

  it('stops on Cancel, making nothing, and a page read after is unheard', async () => {
    const { doc, release } = setUp([textOf('https://one.example'), textOf('www.two.example')]);
    fireEvent.click(screen.getByRole('button', { name: 'Create from the menu' }));
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    release();
    await settle();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(PdfLiveChanges.addedLinks(doc)).toHaveLength(0);
  });

  it('says so where the links cannot be made, making none', async () => {
    const { doc, release, live } = setUp([textOf('https://one.example'), null]);
    vi.mocked(live.engine.pageMatrix).mockRejectedValue(new Error('gone'));
    release();
    fireEvent.click(screen.getByRole('button', { name: 'Create from the menu' }));
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Create 1 link' }));
    await settle();
    expect(PdfLiveChanges.addedLinks(doc)).toHaveLength(0);
    expect(onProblem).toHaveBeenCalledWith(ADDRESS_LINKS_FAILED);
    expect(debugLog).toHaveBeenCalledWith('[pdf] address-links-failed', expect.any(Error));
  });

  it('says so where no address is found, with OK alone', async () => {
    const { release } = setUp([textOf('no address here'), null]);
    release();
    fireEvent.click(screen.getByRole('button', { name: 'Create from the menu' }));
    await settle();
    expect(screen.getByText(NO_ADDRESSES)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'OK' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('the dialog’s notes', () => {
  it('names a page that couldn’t be read, and says where the list is cut', async () => {
    const { PdfAddressLinksDialog } =
      await import('@/components/pdf-document/PdfAddressLinksDialog');
    render(
      <PdfAddressLinksDialog
        shown={{
          kind: 'listed',
          found: {
            found: [
              {
                written: 'www.one.example',
                address: 'https://www.one.example/',
                span: [0, 15],
                quads: [],
                index: 0,
                page: 'Page 1',
              },
            ],
            unread: ['Page 3'],
            cut: true,
          },
          checked: new Set([0]),
        }}
        onCheck={vi.fn()}
        onCheckAll={vi.fn()}
        onCreate={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByText(ADDRESSES_CUT)).toBeTruthy();
    expect(screen.getByText('Page 3 couldn’t be read.')).toBeTruthy();
    expect(disabled('Create 1 link')).toBe(false);
  });
});
