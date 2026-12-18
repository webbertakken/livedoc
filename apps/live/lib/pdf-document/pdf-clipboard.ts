// The clipboard as a PDF document's pictures and shapes use it (docs/specs/035-pdf-documents/objects.md "Arranging":
// Copy, Paste, Where a paste lands, A copy too large to leave its window): the last copy this window made, held whole
// with its pictures' bytes, so a marker on the clipboard still pastes here; how many times it was pasted on each page,
// for where the next lands; the pictures each document already holds, so a paste sends none twice; and the system
// clipboard written and read. A copy's text is written as it is made, the write begun at once so the browser still
// counts it as the person's: a ClipboardItem holding its text to come, else the text once made.
import type { BlobKey } from '@livedoc/document';
import type { ObjectClip } from '@livedoc/pdf-documents';

/** The system clipboard, as a copy writes it and a paste from the menu reads it. */
export type SystemClipboard = {
  readonly write: (text: Promise<string>) => Promise<void>;
  /** The clipboard's text; null where it may not be read. */
  readonly read: () => Promise<string | null>;
};

/** The last copy this window made: its id, the copy once made, and its pastes by page. */
type Held = {
  readonly id: string;
  readonly clip: Promise<ObjectClip | null>;
  readonly pastes: Map<string, number>;
};

let held: Held | null = null;
// The pastes of a copy read from another window, by page: only the last such copy's are counted.
let other: { readonly id: string; readonly pastes: Map<string, number> } | null = null;
// Each document's pictures known to be kept for it, as `<tab> <key>`.
const kept = new Set<string>();

const pageOf = (tab: string, page: number) => `${tab} ${page}`;

export const PdfClipboard = {
  /** A new copy's id. */
  freshId: (): string => crypto.randomUUID(),

  /** The copy this window made last, held from now on. */
  hold: (id: string, clip: Promise<ObjectClip | null>): void => {
    held = { id, clip, pastes: new Map() };
  },

  /** The copy named `id`, where this window made it last; null otherwise. */
  held: (id: string): Promise<ObjectClip | null> | null => (held?.id === id ? held.clip : null),

  /** The copy this window made last, whatever its id; null with none. */
  last: (): { readonly id: string; readonly clip: Promise<ObjectClip | null> } | null => held,

  /** How many times the copy named `id` was pasted on `page` of `tab`, counting this one. */
  pasted: (id: string, tab: string, page: number): number => {
    if (held?.id !== id && other?.id !== id) other = { id, pastes: new Map() };
    const pastes = held?.id === id ? held.pastes : other!.pastes;
    const at = pageOf(tab, page);
    const before = pastes.get(at) ?? 0;
    pastes.set(at, before + 1);
    return before;
  },

  /** Whether `key` is known to be kept for `tab`. */
  isKept: (tab: string, key: BlobKey): boolean => kept.has(`${tab} ${key}`),

  /** `key` known to be kept for `tab`. */
  markKept: (tab: string, key: BlobKey): void => {
    kept.add(`${tab} ${key}`);
  },

  /** Everything forgotten: for tests. */
  forget: (): void => {
    held = null;
    other = null;
    kept.clear();
  },
} as const;

/** The browser's clipboard. */
export const browserClipboard: SystemClipboard = {
  write: async (text) => {
    const clipboard = navigator.clipboard;
    if (typeof ClipboardItem !== 'undefined' && clipboard.write) {
      const blob = text.then((made) => new Blob([made], { type: 'text/plain' }));
      await clipboard.write([new ClipboardItem({ 'text/plain': blob })]);
      return;
    }
    await clipboard.writeText(await text);
  },
  read: async () => {
    try {
      return await navigator.clipboard.readText();
    } catch {
      return null;
    }
  },
};
