// Publish to Web (docs/specs/029-sheets/files-and-print.md "Copies, sharing and publishing", D704): a spreadsheet is
// published while it has an active view link to All tabs; its Link is the share view and its Embed the embed's
// iframe, each opening on the sheet chosen.
import type { ShareLink } from '@livedoc/api-schema';
import { buildEmbedSnippet, tabPin } from '@/lib/embed';

/** The links that publish the workbook: active, view, All tabs; oldest first, so the first stays the one shown. */
export function publishedLinks(links: readonly ShareLink[], now: number): ShareLink[] {
  return links
    .filter(
      (l) => l.role === 'view' && l.tabId === null && (l.expiresAt === null || l.expiresAt > now),
    )
    .sort((a, b) => a.createdAt - b.createdAt);
}

/** What the dialog hands out: the share view's address, or the embed's iframe; opening on `tabId` when given. */
export function publishedAddress(
  origin: string,
  code: string,
  tabId: string | null,
  form: 'link' | 'embed',
): string {
  return form === 'link'
    ? `${origin}/document/shared?s=${encodeURIComponent(code)}${tabPin(tabId)}`
    : buildEmbedSnippet(origin, code, tabId);
}

/** The document's links and the owner's two link actions, as the editor holds them; null for anyone who may not share. */
export type SpreadsheetPublishSource = {
  readonly links: readonly ShareLink[];
  readonly passwordSet: boolean;
  // A view link to All tabs; undefined when it was not made (the editor has said so).
  readonly create: () => Promise<ShareLink | undefined>;
  readonly revoke: (code: string) => Promise<void>;
};
