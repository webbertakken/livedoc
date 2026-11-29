// The one-time notice of a document the Pages migration changed (docs/specs/034-text-documents/migration.md "What a
// person sees"): what it says, read from the record each changed tab holds, and whether this browser has shown it for
// the document already. Pure, but for the browser's record.
import type { PagesRetired } from '@livedoc/document';

/** Where this browser keeps the documents whose notice it has shown. */
export const PAGES_RETIRED_SEEN_KEY = 'livedoc:pages-retired-seen';

export type PagesRetiredNotice =
  | { readonly kind: 'article'; readonly message: string; readonly documentId: string }
  | { readonly kind: 'pages'; readonly message: string };

export const PAGES_RETIRED_PAGES_MESSAGE =
  "Pages mode has been retired. Your pages' content is still here on the canvas.";

/** The notice the document's tabs call for: an article's when one became a text document, else the pages'. */
export function pagesRetiredNoticeOf(
  tabs: readonly { pagesRetired?: PagesRetired }[],
): PagesRetiredNotice | null {
  const records = tabs.flatMap((t) => (t.pagesRetired ? [t.pagesRetired] : []));
  const article = records.flatMap((r) => r.articles)[0];
  if (article)
    return {
      kind: 'article',
      message: `Your article '${article.title}' is now a text document`,
      documentId: article.documentId,
    };
  return records.some((r) => r.otherPages > 0)
    ? { kind: 'pages', message: PAGES_RETIRED_PAGES_MESSAGE }
    : null;
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

const seenOf = (store: Store): string[] => {
  try {
    const raw = JSON.parse(store.getItem(PAGES_RETIRED_SEEN_KEY) ?? '[]') as unknown;
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
};

/** Whether this browser has shown the document's notice. */
export function pagesRetiredSeen(store: Store, documentId: string): boolean {
  return seenOf(store).includes(documentId);
}

/** Notes the document's notice as shown in this browser. */
export function notePagesRetiredSeen(store: Store, documentId: string): void {
  const seen = seenOf(store);
  if (!seen.includes(documentId))
    store.setItem(PAGES_RETIRED_SEEN_KEY, JSON.stringify([...seen, documentId]));
}
