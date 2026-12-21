// Create links from addresses (docs/specs/035-pdf-documents/objects.md "Links": Create links from addresses): every
// page's text read in turn for the addresses written on it that no link covers yet, the file's or one added, and the
// changes that link those chosen, one link a line, each to the address as a reader opens it.
import {
  AddedLink,
  AddedName,
  PageAddresses,
  PDF_ADDRESS_LINKS_MAX,
  PdfChange,
  type FoundAddress,
  type ObjectBounds,
  type PageInfo,
  type PdfEngine,
} from '@livedoc/pdf-documents';
import { pageLabel } from './pdf-link-editing';
import { pdfTextLinkLines } from './pdf-text-link';

/** What the addresses are read from: the open file's engine and its pages. */
export type PdfAddressLinksLive = {
  readonly engine: Pick<PdfEngine, 'pageText' | 'links' | 'pageMatrix'>;
  readonly pages: readonly Pick<PageInfo, 'name' | 'label' | 'width' | 'height'>[];
};

/** The links as Editing changed them: the rectangles added, by page index, and the file's own deleted, by id. */
export type PdfAddressEdits = {
  readonly added: ReadonlyMap<number, readonly { readonly rect: ObjectBounds }[]>;
  readonly removed: ReadonlySet<string>;
};

/** An address found, with its page's index and its page as the list names it ("Page ii"). */
export type PdfAddressFound = FoundAddress & { readonly index: number; readonly page: string };

/** What a reading found: the addresses, the pages that couldn't be read, and whether it stopped at the most listed. */
export type PdfAddressesRead = {
  readonly found: readonly PdfAddressFound[];
  readonly unread: readonly string[];
  readonly cut: boolean;
};

/** The rectangles of the links on page `index` as it stands: the file's not deleted, and those added. */
async function linksOn(
  live: PdfAddressLinksLive,
  edits: PdfAddressEdits,
  index: number,
): Promise<ObjectBounds[]> {
  const file = await live.engine.links(index);
  return [
    ...file.flatMap((link) => (link.id !== null && edits.removed.has(link.id) ? [] : [link.rect])),
    ...(edits.added.get(index) ?? []).map((link) => link.rect),
  ];
}

/**
 * Every page read in turn, `told` the count read after each, which answers whether to go on; null where it stopped.
 * A page whose text or links cannot be read is passed over and named in `unread`.
 */
export async function readAddresses(
  live: PdfAddressLinksLive,
  edits: PdfAddressEdits,
  told: (read: number) => boolean,
): Promise<PdfAddressesRead | null> {
  const found: PdfAddressFound[] = [];
  const unread: string[] = [];
  for (const [index, info] of live.pages.entries()) {
    const page = pageLabel(info, index);
    try {
      const text = await live.engine.pageText(index);
      const onPage = text ? PageAddresses.find(text) : [];
      const unlinked =
        onPage.length > 0 ? PageAddresses.unlinked(onPage, await linksOn(live, edits, index)) : [];
      for (const each of unlinked) {
        if (found.length === PDF_ADDRESS_LINKS_MAX) return { found, unread, cut: true };
        found.push({ ...each, index, page });
      }
    } catch {
      unread.push(page);
    }
    if (!told(index + 1)) return null;
  }
  return { found, unread, cut: false };
}

/** The changes that link each address chosen: one link a line, held on its page. */
export async function addressLinkChanges(
  live: PdfAddressLinksLive,
  chosen: readonly PdfAddressFound[],
): Promise<PdfChange[]> {
  const lines = await Promise.all(
    chosen.map(({ index, quads }) =>
      pdfTextLinkLines(live.engine, live.pages[index], index, quads),
    ),
  );
  return chosen.flatMap(({ index, address }, at) => {
    const page = live.pages[index]!.name;
    return lines[at]!.map((rect) =>
      PdfChange.addLink(page, AddedName.fresh(), AddedLink.of(rect, { address })),
    );
  });
}
