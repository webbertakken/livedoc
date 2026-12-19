// Pages held by a cut or a copy, for every tab of this browser (docs/specs/035-pdf-documents/organising-pages.md
// "Moving and duplicating"): what is held stays until the next cut or copy anywhere, so a paste in another PDF
// document puts copies of them there. A cut pasted elsewhere asks the document it came from to delete them: the
// surface of that document, open in some tab of this browser, answers and deletes them; where none answers, they stay.
import { PageName } from '@livedoc/pdf-documents';

/** Where held pages came from: a PDF document's tab, as its reads name it, and the document's name as shown. */
export type PdfPagesSource = {
  readonly ownerId: string;
  readonly documentId: string;
  readonly tabId: string;
  readonly shareCode: string | null;
  readonly name: string;
};

/** The pages a cut or a copy holds. */
export type HeldPages = {
  /** This hold's own id: a cut is taken once. */
  readonly id: string;
  readonly op: 'cut' | 'copy';
  readonly from: PdfPagesSource;
  /** The pages held, in the live order they stood in. */
  readonly pages: readonly PageName[];
  /** Whether the document they came from lets them be copied out of it. */
  readonly copyOut: boolean;
};

export type PdfPagesHeld = {
  readonly hold: (held: HeldPages) => void;
  /** What is held now; null where nothing is, or what is kept cannot be read. */
  readonly read: () => HeldPages | null;
  /** Lets go of the hold `id`, where it is still the one held. */
  readonly drop: (id: string) => void;
  /** Asks the document a cut came from to delete its pages: true where its surface answered that it does. */
  readonly take: (held: HeldPages) => Promise<boolean>;
  /** Hears each take of pages that came from `from`, answering that they are being deleted. */
  readonly onTake: (
    from: Pick<PdfPagesSource, 'documentId' | 'tabId'>,
    listener: (held: HeldPages) => void,
  ) => () => void;
};

/** Where held pages are kept, in this browser's own storage. */
export const PDF_PAGES_HELD_KEY = 'livedoc:v2:pdf-pages-held';

const CHANNEL = 'livedoc:pdf-pages-held';

/**
 * How long a cut pasted elsewhere waits for the document it came from to answer. A message between two tabs of one
 * browser lands within milliseconds; a second covers a tab busy drawing pages. Safe from 200 ms to 5 s.
 */
export const PDF_PAGES_TAKE_WAIT_MS = 1000;

const isText = (value: unknown): value is string => typeof value === 'string';

/** The held pages in `value`, read back from storage or a message; null where it is not them. */
export function parseHeldPages(value: unknown): HeldPages | null {
  if (typeof value !== 'object' || value === null) return null;
  const held = value as Record<string, unknown>;
  const from = held.from as Record<string, unknown> | null | undefined;
  if (!isText(held.id) || (held.op !== 'cut' && held.op !== 'copy')) return null;
  if (typeof held.copyOut !== 'boolean' || !Array.isArray(held.pages)) return null;
  if (typeof from !== 'object' || from === null) return null;
  if (![from.ownerId, from.documentId, from.tabId, from.name].every(isText)) return null;
  if (from.shareCode !== null && !isText(from.shareCode)) return null;
  const pages = held.pages.map(PageName.parse);
  if (pages.length === 0 || pages.some((page) => page === null)) return null;
  return {
    id: held.id,
    op: held.op,
    copyOut: held.copyOut,
    pages: pages as PageName[],
    from: {
      ownerId: from.ownerId as string,
      documentId: from.documentId as string,
      tabId: from.tabId as string,
      shareCode: from.shareCode,
      name: from.name as string,
    },
  };
}

type Message =
  | { readonly kind: 'take'; readonly held: HeldPages }
  | { readonly kind: 'taking'; readonly id: string };

/**
 * A channel between this browser's tabs: a stand-in in tests. Each take and each listener opens its own, since a
 * channel never hears what it posts itself, and two PDF documents may share one tab.
 */
export type PagesHeldChannel = Pick<
  BroadcastChannel,
  'postMessage' | 'addEventListener' | 'removeEventListener' | 'close'
>;

/** Held pages kept in `storage` and told between tabs through channels `channelOf` opens. */
export function pdfPagesHeld({
  storage,
  channelOf,
  wait = () => new Promise((settle) => setTimeout(settle, PDF_PAGES_TAKE_WAIT_MS)),
}: {
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  channelOf: () => PagesHeldChannel;
  wait?: () => Promise<void>;
}): PdfPagesHeld {
  const read = () => {
    try {
      const kept = storage.getItem(PDF_PAGES_HELD_KEY);
      return kept === null ? null : parseHeldPages(JSON.parse(kept));
    } catch {
      return null;
    }
  };
  return {
    hold: (held) => {
      try {
        storage.setItem(PDF_PAGES_HELD_KEY, JSON.stringify(held));
      } catch {
        // Storage refused (full, or off): nothing is held anywhere, as after a paste.
        storage.removeItem(PDF_PAGES_HELD_KEY);
      }
    },
    read,
    drop: (id) => {
      if (read()?.id === id) storage.removeItem(PDF_PAGES_HELD_KEY);
    },
    take: async (held) => {
      const channel = channelOf();
      let answered = false;
      const hear = (event: Event) => {
        const message = (event as MessageEvent<Message>).data;
        if (message?.kind === 'taking' && message.id === held.id) answered = true;
      };
      channel.addEventListener('message', hear);
      channel.postMessage({ kind: 'take', held } satisfies Message);
      await wait();
      channel.removeEventListener('message', hear);
      channel.close();
      return answered;
    },
    onTake: (from, listener) => {
      const channel = channelOf();
      const hear = (event: Event) => {
        const message = (event as MessageEvent<Message>).data;
        if (message?.kind !== 'take') return;
        const held = parseHeldPages(message.held);
        if (!held || held.op !== 'cut') return;
        if (held.from.documentId !== from.documentId || held.from.tabId !== from.tabId) return;
        channel.postMessage({ kind: 'taking', id: held.id } satisfies Message);
        listener(held);
      };
      channel.addEventListener('message', hear);
      return () => {
        channel.removeEventListener('message', hear);
        channel.close();
      };
    },
  };
}

let browserHeld: PdfPagesHeld | null = null;

/** This browser's held pages: its local storage, and one channel between its tabs. */
export function browserPagesHeld(): PdfPagesHeld {
  browserHeld ??= pdfPagesHeld({
    storage: window.localStorage,
    channelOf: () => new BroadcastChannel(CHANNEL),
  });
  return browserHeld;
}
