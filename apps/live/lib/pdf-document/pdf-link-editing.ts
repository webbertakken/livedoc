// The link editor of a PDF's Link tool (docs/specs/035-pdf-documents/objects.md "Links": The Link tool): what Link
// offers as it is typed in (the document's pages, then the person's LiveDoc documents), what a link's Link holds when
// it is opened, and what applying what was typed makes of it: a page, an address a reader may open, its removal,
// or why it is refused. Pure.
import {
  AddedLink,
  LinkTarget,
  PDF_LINK_MAX_CHARS,
  type AddedLinkTo,
  type PageInfo,
} from '@livedoc/pdf-documents';
import type { OfficeLinkOffer } from '@/components/office/OfficeLinkEditor';
import {
  documentAddress,
  documentIdOf,
  linkAddress,
  matchingDocuments,
  type LinkDocument,
} from '@/lib/text-document/text-document-links';

/** The groups Link offers, in order (objects.md "Links": The Link tool). */
export const PDF_LINK_GROUPS = [
  ['pages', 'Pages'],
  ['documents', 'LiveDoc documents'],
] as const;

/** The most pages Link offers at once, as many as it offers documents (default). */
export const PDF_LINK_PAGES_MAX = 8;

/** Said under Link where the address is one a reader would not open (objects.md "Errors"). */
export const PDF_LINK_REFUSED = 'Links can go to web addresses (http, https) and email addresses.';
/** Said under Link where the address is past PDF_LINK_MAX_CHARS (objects.md "Errors"). */
export const PDF_LINK_TOO_LONG = 'Use a shorter address';

type Page = Pick<PageInfo, 'name' | 'label'>;

const PAGE_HREF = /^#page=(\d+)$/;

/** Link's text for a page of the document: its number, counted from one. */
export const pageHref = (number: number): string => `#page=${number}`;

/** What a page is called in Link's offers: its label where the file gives one, else its number. */
const pageLabel = (page: Page, at: number): string => `Page ${page.label ?? String(at + 1)}`;

/** What Link offers for what is typed: once a word is typed, the pages it starts, then the documents it names. */
export function pdfLinkOffers(
  typed: string,
  pages: readonly Page[],
  documents: readonly LinkDocument[],
  origin: string,
): OfficeLinkOffer[] {
  const word = typed
    .trim()
    .toLowerCase()
    .replace(/^page\s*/, '');
  const pageOffers =
    typed.trim() === ''
      ? []
      : pages
          .map((page, at) => ({ page, at }))
          .filter(
            ({ page, at }) =>
              String(at + 1).startsWith(word) ||
              (page.label !== null && page.label.toLowerCase().startsWith(word)),
          )
          .slice(0, PDF_LINK_PAGES_MAX)
          .map(({ page, at }) => ({
            group: 'pages',
            key: `p:${page.name}`,
            label: pageLabel(page, at),
            value: pageHref(at + 1),
          }));
  return [
    ...pageOffers,
    ...matchingDocuments(documents, typed).map((d) => ({
      group: 'documents',
      key: `d:${d.id}`,
      label: d.name.trim() || 'Untitled',
      value: documentAddress(d.id, origin),
    })),
  ];
}

/**
 * What Link holds as a link's editor opens: its page's text, or its address; empty for a page gone, a file or an
 * action (objects.md "Links": a link of the file).
 */
export function pdfTargetHref(target: LinkTarget, pages: readonly Page[]): string {
  if (target.kind === 'address') return target.address;
  if (target.kind !== 'place') return '';
  const at = pages.findIndex((page) => page.name === target.page);
  return at < 0 ? '' : pageHref(at + 1);
}

/** What Link holds as an added link's editor opens. */
export const pdfLinkHref = (to: AddedLinkTo, pages: readonly Page[]): string =>
  pdfTargetHref(AddedLink.target(to), pages);

/** What applying Link makes: where the link goes, its removal (Link empty), or why it is refused. */
export type PdfLinkApplied =
  | { readonly kind: 'to'; readonly to: AddedLinkTo }
  | { readonly kind: 'none' }
  | { readonly kind: 'refused'; readonly reason: 'scheme' | 'length'; readonly problem: string };

export function pdfLinkApplied(typed: string, pages: readonly Page[]): PdfLinkApplied {
  const text = typed.trim();
  if (text === '') return { kind: 'none' };
  const page = PAGE_HREF.exec(text);
  if (page) {
    const at = Number(page[1]) - 1;
    const named = pages[at];
    return named
      ? { kind: 'to', to: { page: named.name } }
      : { kind: 'refused', reason: 'scheme', problem: PDF_LINK_REFUSED };
  }
  if (text.length > PDF_LINK_MAX_CHARS)
    return { kind: 'refused', reason: 'length', problem: PDF_LINK_TOO_LONG };
  // A bare domain becomes https://, a bare email address mailto:, as the text document's editor makes them.
  const written = linkAddress(text);
  const target = 'href' in written ? LinkTarget.ofAddress(written.href) : null;
  if (target?.kind === 'address') return { kind: 'to', to: { address: target.address } };
  return target?.kind === 'refused' && target.reason === 'link_too_long'
    ? { kind: 'refused', reason: 'length', problem: PDF_LINK_TOO_LONG }
    : { kind: 'refused', reason: 'scheme', problem: PDF_LINK_REFUSED };
}

/** Where a link goes, as telemetry names it (objects.md "Telemetry and observability"). */
export const PDF_LINK_TYPES = {
  page: 'Page',
  address: 'Address',
  document: 'Document',
} as const;

/** Where a link goes, as its telemetry type and log line name it: never the address itself. */
export function pdfLinkKind(to: AddedLinkTo, origin: string): 'page' | 'address' | 'document' {
  if ('page' in to) return 'page';
  return documentIdOf(to.address, origin) === null ? 'address' : 'document';
}
