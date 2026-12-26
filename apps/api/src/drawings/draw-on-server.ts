// Drawing a tab on the server (docs/specs/006-document/document-snapshots.md "A drawing has an end"): the one door of
// this Worker to the shared renderer, so no route can draw without a limit. A drawing past it stops where it is; the
// person's own editor has no limit, for that work is their own computer's.
import {
  DrawingTooLargeError,
  renderElementsToSvg,
  SERVER_DRAWING_MAX_SIZE,
  type Tab,
} from '@livedoc/document';
import { MarkupTooLargeError, markupWithin } from '@livedoc/icons/markup-tag';

export type Picture =
  | { type: 'svg'; body: string }
  | { type: 'png'; body: Uint8Array }
  // A download (a spreadsheet's, a text document's), kept as a picture is, with what its answer says about it.
  | { type: 'file'; body: Uint8Array; headers?: Record<string, string> }
  | { type: 'too-large' };

export const TOO_LARGE: Picture = { type: 'too-large' };

type DrawWith = Omit<NonNullable<Parameters<typeof renderElementsToSvg>[1]>, 'maxSize'>;

function pictureOf(tabId: string, write: () => string): Picture {
  try {
    const body = write();
    if (body.length > SERVER_DRAWING_MAX_SIZE) throw new DrawingTooLargeError();
    console.info('[drawing] drawn', { tabId, size: body.length });
    return { type: 'svg', body };
  } catch (error) {
    if (!(error instanceof DrawingTooLargeError || error instanceof MarkupTooLargeError))
      throw error;
    console.warn('[drawing] stopped, too large', { tabId });
    return TOO_LARGE;
  }
}

/** A tab's elements, drawn. */
export const drawOnServer = (tab: Tab, drawWith: DrawWith): Picture =>
  pictureOf(tab.id, () =>
    renderElementsToSvg(tab, { ...drawWith, maxSize: SERVER_DRAWING_MAX_SIZE }),
  );

/** A tab that is no canvas (a form, a page of a text document), written by its own drawer; null when there is nothing on
 *  it to show. */
export function writeOnServer(tabId: string, write: () => string | null): Picture | null {
  const picture = pictureOf(tabId, () => markupWithin(SERVER_DRAWING_MAX_SIZE, write) ?? '');
  return picture.type === 'svg' && picture.body === '' ? null : picture;
}
