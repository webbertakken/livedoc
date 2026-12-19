// Pages made of what the clipboard holds (docs/specs/035-pdf-documents/organising-pages.md "Inserting": Insert ▸ From
// the clipboard): a picture taken before text; a picture's page of its own size, a pixel three quarters of a point;
// text kept as its rules say, laid out a box's worth at a time, and cut into pages of as many lines as fit between
// the margins. The clipboard and the layout are handed in, so what is decided here is tested without a browser.
import {
  ADDED_LOOK,
  AddedTextBox,
  PDF_CLIPBOARD_KIND,
  PDF_CLIPBOARD_TEXT_MARGIN_PT,
  PDF_CLIPBOARD_TEXT_MAX_CHARS,
  PDF_TEXT_ASCENT_EM,
  PDF_TEXT_BOX_MAX_CHARS,
  PDF_TEXT_BOX_MIN_WIDTH_PT,
  PDF_TEXT_BOX_NEW_SIZE_PT,
  PDF_TEXT_DESCENT_EM,
  PDF_TEXT_SINGLE_LEADING,
  PageSource,
  type AddedTextBoxLook,
  type PageContent,
  type TextBoxEdit,
  type TextBoxLaidOut,
} from '@livedoc/pdf-documents';
import type { PictureDrawing } from './custom-stamp-picture';
import type { FieldPictureSend } from './pdf-field-picture';
import type { BlankPagePlace, ClipboardPage } from './pdf-page-insert';
import {
  keepPagePicture,
  PAGE_PICTURE_COPY,
  sendPagePicture,
  type PagePictureRefusal,
} from './pdf-page-picture';

/** What Insert ▸ From the clipboard says `(default)` (organising-pages.md "Inserting", "Errors"). */
export const PdfClipboardPagesCopy = {
  title: 'Insert from the clipboard',
  busy: 'Inserting…',
  empty: 'The clipboard holds no picture or text to insert.',
  denied: "LiveDoc couldn't read the clipboard. Allow it in your browser, then try again.",
  tooLong: `That text is too long to insert. Copy at most ${PDF_CLIPBOARD_TEXT_MAX_CHARS.toLocaleString('en-GB')} characters.`,
  unlaid: "That text couldn't be inserted. Try again.",
  picture: (where: BlankPagePlace, page: number, smaller: boolean) =>
    `Picture inserted ${placeWords(where, page)}${smaller ? ', drawn smaller to fit' : ''}.`,
  text: (count: number, where: BlankPagePlace, page: number) =>
    `${count === 1 ? '1 page' : `${count} pages`} of text inserted ${placeWords(where, page)}.`,
} as const;

const placeWords = (where: BlankPagePlace, page: number): string =>
  ({
    after: `after page ${page + 1}`,
    before: `before page ${page + 1}`,
    start: 'at the start',
    end: 'at the end',
  })[where];

/** Why the clipboard gave nothing to insert, as `clipboard-pages-refused` logs it. */
export type ClipboardRefusal = 'empty' | 'denied' | 'too-long';

/** What the clipboard holds to insert: a picture's bytes or text as it is kept; or why it holds none. */
export type ClipboardHeld =
  | { readonly kind: 'picture'; readonly bytes: Uint8Array<ArrayBuffer> }
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'refused'; readonly reason: ClipboardRefusal };

/** The browser's clipboard, as far as reading it goes. */
export type ClipboardReading = {
  readonly read?: () => Promise<readonly ClipboardItem[]>;
  readonly readText: () => Promise<string>;
};

/** A control character other than a tab or a line break. */
// oxlint-disable-next-line no-control-regex -- the control characters are what is matched.
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f]/g;

/**
 * Copied text as it is inserted: line endings as line breaks, tabs kept, other control characters left out, and the
 * blank lines and spaces at its start and end; a LiveDoc copy of objects, marks or text boxes is none. Empty for none.
 */
export function clipboardText(copied: string): string {
  if (isLiveDocCopy(copied)) return '';
  return copied
    .replace(/\r\n?/g, '\n')
    .replace(CONTROL, '')
    .replace(/^\s+/, '')
    .replace(/\s+$/, '');
}

/** Whether the text is a LiveDoc copy of objects, marks or text boxes, of any version: JSON of its kind. */
function isLiveDocCopy(copied: string): boolean {
  if (!copied.includes(PDF_CLIPBOARD_KIND)) return false;
  try {
    const parsed: unknown = JSON.parse(copied);
    return (
      typeof parsed === 'object' &&
      parsed !== null &&
      (parsed as { kind?: unknown }).kind === PDF_CLIPBOARD_KIND
    );
  } catch {
    return false;
  }
}

const isDenied = (error: unknown): boolean =>
  error instanceof Error && (error.name === 'NotAllowedError' || error.name === 'SecurityError');

async function pictureOf(items: readonly ClipboardItem[]): Promise<Uint8Array<ArrayBuffer> | null> {
  for (const item of items) {
    const type = item.types.find((each) => each.startsWith('image/'));
    if (!type) continue;
    return new Uint8Array(await (await item.getType(type)).arrayBuffer());
  }
  return null;
}

async function textOf(items: readonly ClipboardItem[]): Promise<string> {
  for (const item of items) {
    if (item.types.includes('text/plain')) return (await item.getType('text/plain')).text();
  }
  return '';
}

/** Copied text as kept, or why it is refused. */
function heldText(copied: string): ClipboardHeld {
  const text = clipboardText(copied);
  if (!text) return { kind: 'refused', reason: 'empty' };
  if (text.length > PDF_CLIPBOARD_TEXT_MAX_CHARS) return { kind: 'refused', reason: 'too-long' };
  return { kind: 'text', text };
}

/**
 * What `clipboard` holds to insert, a picture before text (organising-pages.md "Inserting"); its text alone where
 * the browser reads no more of it. Refused `denied` where the browser will not let it be read.
 */
export async function readClipboardForPages(clipboard: ClipboardReading): Promise<ClipboardHeld> {
  if (clipboard.read) {
    try {
      const items = await clipboard.read();
      const picture = await pictureOf(items);
      return picture ? { kind: 'picture', bytes: picture } : heldText(await textOf(items));
    } catch (error) {
      if (isDenied(error)) return { kind: 'refused', reason: 'denied' };
    }
  }
  try {
    return heldText(await clipboard.readText());
  } catch {
    return { kind: 'refused', reason: 'denied' };
  }
}

/** A picture's page, in points, from its size in pixels: three quarters of a point a pixel, within a page's sides. */
export function picturePageSize(width: number, height: number): readonly [number, number] {
  const from = PageSource.blank(width * 0.75, height * 0.75);
  return 'size' in from ? from.size : [width * 0.75, height * 0.75];
}

/** Where a page of copied text holds its box: its look, in `font`, and the most lines between its margins. */
export function textPageLook(
  page: { readonly width: number; readonly height: number },
  font: string,
): { readonly look: AddedTextBoxLook; readonly lines: number } {
  const size = PDF_TEXT_BOX_NEW_SIZE_PT;
  const margin = Math.min(PDF_CLIPBOARD_TEXT_MARGIN_PT, Math.min(page.width, page.height) / 8);
  const width = Math.max(PDF_TEXT_BOX_MIN_WIDTH_PT, page.width - 2 * margin);
  // n lines take an ascent, n - 1 leadings and a descent of the height between the margins.
  const room = page.height - 2 * margin - (PDF_TEXT_ASCENT_EM + PDF_TEXT_DESCENT_EM) * size;
  const lines = Math.max(1, Math.floor(room / (PDF_TEXT_SINGLE_LEADING * size)) + 1);
  const top = page.height - margin - PDF_TEXT_ASCENT_EM * size;
  return { look: { at: { x: margin, y: top }, width, size, font }, lines };
}

/** Whether the UTF-16 unit at `at` is the second of a pair, which a cut never splits from its first. */
const midPair = (text: string, at: number): boolean => {
  const unit = text.charCodeAt(at);
  return unit >= 0xdc00 && unit <= 0xdfff;
};

/**
 * The text cut into pieces of at most `max` characters a box lays out at once, each ending at a line break where one
 * comes, else after a space, else anywhere but inside a pair; together they are the text.
 */
export function textChunks(text: string, max = PDF_TEXT_BOX_MAX_CHARS): string[] {
  const chunks: string[] = [];
  let start = 0;
  while (text.length - start > max) {
    const window = text.slice(start, start + max);
    const broken = window.lastIndexOf('\n') + 1;
    const spaced = window.lastIndexOf(' ') + 1;
    let end = start + (broken > 0 ? broken : spaced > 0 ? spaced : max);
    if (midPair(text, end)) end -= 1;
    chunks.push(text.slice(start, end));
    start = end;
  }
  chunks.push(text.slice(start));
  return chunks;
}

/** A line as a box laid it out: its first character's index and the index after its last. */
export type ClipboardLine = { readonly start: number; readonly end: number };

/**
 * Each page's text: the chunks' lines, each chunk's as its own box laid them out, run on as one text and cut every
 * `perPage` lines; a page's leading line breaks and its ending white space left out, and a page left blank dropped.
 */
export function textPages(
  chunks: readonly string[],
  laid: readonly (readonly ClipboardLine[])[],
  perPage: number,
): string[] {
  const text = chunks.join('');
  const lines: ClipboardLine[] = [];
  let offset = 0;
  chunks.forEach((chunk, at) => {
    for (const { start, end } of laid[at] ?? []) {
      // A chunk ending in a line break lays an empty last line, which the next chunk's first line stands in for.
      if (start === end && start === chunk.length && at < chunks.length - 1) continue;
      lines.push({ start: start + offset, end: end + offset });
    }
    offset += chunk.length;
  });
  const pages: string[] = [];
  const step = Math.max(1, Math.floor(perPage));
  for (let at = 0; at < lines.length; at += step) {
    const run = lines.slice(at, at + step);
    const words = text
      .slice(run[0]!.start, run.at(-1)!.end)
      .replace(/^\n+/, '')
      .replace(/\s+$/, '');
    if (words) pages.push(words);
  }
  return pages;
}

/** Why no pages were made of what the clipboard held, as `clipboard-pages-refused` logs it. */
export type ClipboardPagesRefusal = ClipboardRefusal | 'unlaid' | PagePictureRefusal;

/** What a person sees for each refusal (organising-pages.md "Errors"). */
export const CLIPBOARD_PAGES_REFUSED: Readonly<Record<ClipboardPagesRefusal, string>> = {
  empty: PdfClipboardPagesCopy.empty,
  denied: PdfClipboardPagesCopy.denied,
  'too-long': PdfClipboardPagesCopy.tooLong,
  unlaid: PdfClipboardPagesCopy.unlaid,
  ...PAGE_PICTURE_COPY,
};

/** What making the pages takes: the page a text box is laid out against, and how a picture is read and kept. */
export type ClipboardPagesDeps = {
  /** Lays out an added box, as the engine does; null where it cannot. */
  readonly lay: (edit: TextBoxEdit) => Promise<Pick<TextBoxLaidOut, 'layout'> | null>;
  /** A page of the document to lay a box out against, by index. */
  readonly page: number;
  /** The size a blank page takes where the pages go. */
  readonly size: { readonly width: number; readonly height: number };
  /** The person's Default font. */
  readonly font: string;
  readonly drawing: PictureDrawing<unknown>;
  /** Keeps a picture for the document; null where the deployment keeps no files. */
  readonly send: FieldPictureSend | null;
};

/** The pages made of what the clipboard held, with what the insert says of them; or why none were made. */
export type ClipboardPagesMade =
  | {
      readonly ok: true;
      readonly kind: 'picture' | 'text';
      readonly pages: readonly ClipboardPage[];
      readonly smaller: boolean;
    }
  | { readonly ok: false; readonly reason: ClipboardPagesRefusal };

/**
 * The pages made of `held` (organising-pages.md "Inserting"): a picture kept, drawn smaller without asking where it is
 * too large, on a page of its size it fills; or text laid out a box's worth at a time and cut into pages, a box each.
 */
export async function makeClipboardPages(
  held: Exclude<ClipboardHeld, { kind: 'refused' }>,
  deps: ClipboardPagesDeps,
): Promise<ClipboardPagesMade> {
  if (held.kind === 'picture') {
    let kept = await keepPagePicture(held.bytes, deps.drawing);
    const smaller = !kept.ok && kept.reason === 'larger';
    if (smaller) kept = await keepPagePicture(held.bytes, deps.drawing, true);
    if (!kept.ok)
      return { ok: false, reason: kept.reason === 'larger' ? 'too_large' : kept.reason };
    if (!deps.send) return { ok: false, reason: 'failed' };
    const sent = await sendPagePicture(kept, deps.send);
    if (!sent.ok)
      return { ok: false, reason: sent.reason === 'larger' ? 'too_large' : sent.reason };
    const size = picturePageSize(sent.picture.width, sent.picture.height);
    const content: PageContent = { picture: sent.picture, box: [0, 0, size[0], size[1]], turn: 0 };
    return { ok: true, kind: 'picture', pages: [{ size, content }], smaller };
  }
  const { look, lines } = textPageLook(deps.size, deps.font);
  const chunks = textChunks(held.text);
  const laid: (readonly ClipboardLine[])[] = [];
  for (const chunk of chunks) {
    const out = await deps.lay({
      page: deps.page,
      lines: [],
      text: [{ text: chunk, look: ADDED_LOOK }],
      added: look,
    });
    if (!out) return { ok: false, reason: 'unlaid' };
    laid.push(out.layout.lines);
  }
  const size = [deps.size.width, deps.size.height] as const;
  const pages = textPages(chunks, laid, lines).map((words): ClipboardPage => ({
    size,
    box: AddedTextBox.of(look, [{ text: words, look: ADDED_LOOK }]),
  }));
  if (pages.length === 0) return { ok: false, reason: 'empty' };
  return { ok: true, kind: 'text', pages, smaller: false };
}
