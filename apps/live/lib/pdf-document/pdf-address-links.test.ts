import { describe, expect, it, vi } from 'vitest';
import {
  PageName,
  PDF_ADDRESS_LINKS_MAX,
  PageText,
  type ObjectBounds,
  type PageLink,
} from '@livedoc/pdf-documents';
import { addressLinkChanges, readAddresses, type PdfAddressLinksLive } from './pdf-address-links';
import type { PdfAddressEdits } from './pdf-address-links';

// objects.md "Links": Create links from addresses, the pages read, the linked left out, a page unread, the links made.

const PAGES = [
  { name: PageName.ofObject(4), label: null, width: 612, height: 792 },
  { name: PageName.ofObject(9), label: 'ii', width: 612, height: 792 },
  { name: PageName.ofObject(12), label: null, width: 612, height: 792 },
];

/** A page holding `text` on one line from x 72, y 700, each character 6 points wide and 8 tall. */
function textOf(text: string): PageText {
  const boxes = [...text].flatMap((_c, at) => [72 + 6 * at, 700, 78 + 6 * at, 708]);
  return PageText.of(
    [...text].map((c) => c.codePointAt(0)!),
    boxes,
  );
}

const fileLink = (id: string | null, rect: ObjectBounds): PageLink & { id: string | null } => ({
  id,
  rect,
  target: { kind: 'address', address: 'https://linked.example/' },
  ...{ look: null, locked: false, drawn: false },
});

function liveOf(texts: readonly (PageText | null | 'fails')[], links: PageLink[][] = []) {
  const live: PdfAddressLinksLive = {
    engine: {
      pageText: vi.fn(async (index: number) => {
        const text = texts[index];
        if (text === 'fails') throw new Error('unreadable');
        return text ?? null;
      }),
      links: vi.fn(async (index: number) => links[index] ?? []),
      pageMatrix: vi.fn(async () => [1, 0, 0, -1, 0, 792] as const),
    },
    pages: PAGES,
  };
  return live;
}

const NO_EDITS: PdfAddressEdits = { added: new Map(), removed: new Set() };

describe('reading the addresses', () => {
  it('lists every address no link covers, by page, telling each page read', async () => {
    const live = liveOf(
      [textOf('a https://one.example b'), 'fails', textOf('www.three.example')],
      // Page one's address is covered by a link of the file deleted: it is listed.
      [[fileLink('o:3', [72, 690, 300, 720])]],
    );
    const told: number[] = [];
    const read = await readAddresses(live, { ...NO_EDITS, removed: new Set(['o:3']) }, (count) => {
      told.push(count);
      return true;
    });
    expect(read!.found.map(({ address, index, page }) => [address, index, page])).toEqual([
      ['https://one.example/', 0, 'Page 1'],
      ['https://www.three.example/', 2, 'Page 3'],
    ]);
    expect(read!.unread).toEqual(['Page ii']);
    expect(read!.cut).toBe(false);
    expect(told).toEqual([1, 2, 3]);
  });

  it('leaves out an address a link of the file or one added covers', async () => {
    const live = liveOf(
      [textOf('https://one.example'), textOf('https://two.example')],
      [[fileLink(null, [72, 690, 300, 720])]],
    );
    const added = new Map([[1, [{ rect: [72, 690, 300, 720] as ObjectBounds }]]]);
    const read = await readAddresses(live, { ...NO_EDITS, added }, () => true);
    expect(read!.found).toEqual([]);
  });

  it('stops where it is told to, answering nothing', async () => {
    const live = liveOf([textOf('https://one.example'), textOf('https://two.example')]);
    expect(await readAddresses(live, NO_EDITS, () => false)).toBeNull();
    expect(live.engine.pageText).toHaveBeenCalledTimes(1);
  });

  it('lists at most PDF_ADDRESS_LINKS_MAX, saying it cut', async () => {
    const many = Array.from(
      { length: PDF_ADDRESS_LINKS_MAX + 1 },
      (_n, at) => `www.a${at}.example`,
    );
    const live = liveOf([textOf(many.join(' '))]);
    const read = await readAddresses(live, NO_EDITS, () => true);
    expect(read!.found).toHaveLength(PDF_ADDRESS_LINKS_MAX);
    expect(read!.cut).toBe(true);
  });
});

describe('the links made', () => {
  it('are one a line of each address chosen, to the address as a reader opens it', async () => {
    const live = liveOf([textOf('see www.one.example')]);
    const read = await readAddresses(live, NO_EDITS, () => true);
    const changes = await addressLinkChanges(live, read!.found);
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({
      root: 'objects',
      put: {
        kind: 'link',
        rect: [72 + 6 * 4, 700, 72 + 6 * 19, 708],
        to: { address: 'https://www.one.example/' },
      },
    });
    expect(String(changes[0]!.id).startsWith(PAGES[0]!.name)).toBe(true);
  });
});
