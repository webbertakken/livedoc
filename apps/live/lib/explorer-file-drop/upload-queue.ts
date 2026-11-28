// The upload list's state (docs/specs/013-workspace/explorer-file-drop.md "The upload list"): every dropped file in
// drop order with its state and progress, the batch's progress by bytes, its title, Retry, and the arrivals a settled
// batch selects. Pure: the hook that sends the files drives it.

export type FileKind = 'pdf' | 'spreadsheet' | 'text-document';

/** One dropped file, as the list knows it; its bytes stay with the hook that sends it. */
export type UploadFile = {
  readonly id: string;
  readonly name: string;
  readonly size: number;
  /** What it becomes, or null for a kind LiveDoc can't open. */
  readonly kind: FileKind | null;
  /** The folder it lands in; none: the root of My Documents. */
  readonly place: { readonly folderId?: string };
  /** The file itself, kept for its send and a retry. */
  readonly source: File;
};

export type UploadState = 'waiting' | 'uploading' | 'added' | 'failed';

export type UploadEntry = {
  readonly file: UploadFile;
  readonly state: UploadState;
  /** How far it is, 0 to 1. */
  readonly share: number;
  readonly documentId?: string;
  /** Why it failed, in the person's words. */
  readonly reason?: string;
  /** Its preview, once added: still being drawn, or settled however it ended. */
  readonly preview?: 'pending' | 'done';
};

export type UploadQueue = { readonly entries: readonly UploadEntry[] };

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const files = (n: number) => `${n} ${n === 1 ? 'file' : 'files'}`;
// An empty file still weighs a byte, so a batch of them moves.
const weight = (entry: UploadEntry) => Math.max(1, entry.file.size);

const update = (
  q: UploadQueue,
  id: string,
  change: (e: UploadEntry) => UploadEntry,
): UploadQueue =>
  q.entries.some((e) => e.file.id === id)
    ? { entries: q.entries.map((e) => (e.file.id === id ? change(e) : e)) }
    : q;

const waiting = ({ file }: UploadEntry): UploadEntry => ({ file, state: 'waiting', share: 0 });

export const UploadQueue = {
  empty: (): UploadQueue => ({ entries: [] }),

  add: (q: UploadQueue, added: readonly UploadFile[]): UploadQueue => ({
    entries: [
      ...q.entries,
      ...added.map((file) => ({ file, state: 'waiting' as const, share: 0 })),
    ],
  }),

  /** The next file to send, first dropped first. */
  next: (q: UploadQueue): UploadEntry | null =>
    q.entries.find((e) => e.state === 'waiting') ?? null,

  start: (q: UploadQueue, id: string): UploadQueue =>
    update(q, id, (e) => ({ ...e, state: 'uploading', share: 0 })),

  report: (q: UploadQueue, id: string, share: number): UploadQueue =>
    update(q, id, (e) => ({ ...e, share: clamp(share) })),

  /** Added as `documentId`; `previewPending` when this browser still draws its preview. */
  added: (q: UploadQueue, id: string, documentId: string, previewPending = false): UploadQueue =>
    update(q, id, ({ file }) => ({
      file,
      state: 'added',
      share: 1,
      documentId,
      preview: previewPending ? 'pending' : 'done',
    })),

  previewed: (q: UploadQueue, id: string): UploadQueue =>
    update(q, id, (e) => ({ ...e, preview: 'done' })),

  failed: (q: UploadQueue, id: string, reason: string): UploadQueue =>
    update(q, id, ({ file }) => ({ file, state: 'failed', share: 0, reason })),

  retry: (q: UploadQueue, id: string): UploadQueue => update(q, id, waiting),

  retryAll: (q: UploadQueue): UploadQueue => ({
    entries: q.entries.map((e) => (e.state === 'failed' ? waiting(e) : e)),
  }),

  isSettled: (q: UploadQueue): boolean =>
    q.entries.every((e) => e.state === 'added' || e.state === 'failed'),

  hasFailures: (q: UploadQueue): boolean => q.entries.some((e) => e.state === 'failed'),

  /** The batch's progress over all its bytes, 0 to 1; a failed file counts as done. */
  progress: (q: UploadQueue): number => {
    const total = q.entries.reduce((sum, e) => sum + weight(e), 0);
    if (total === 0) return 0;
    const done = q.entries.reduce(
      (sum, e) => sum + weight(e) * (e.state === 'failed' ? 1 : e.share),
      0,
    );
    return done / total;
  },

  title: (q: UploadQueue): string | null => {
    if (q.entries.length === 0) return null;
    if (!UploadQueue.isSettled(q)) return `Uploading ${files(q.entries.length)}`;
    const added = q.entries.filter((e) => e.state === 'added').length;
    const failed = q.entries.length - added;
    if (failed === 0) return `${files(added)} added`;
    if (added === 0) return `${files(failed)} failed`;
    return `${files(added)} added, ${failed} failed`;
  },

  /** The documents the batch made, in drop order. */
  arrivals: (q: UploadQueue): string[] =>
    q.entries.flatMap((e) => (e.documentId ? [e.documentId] : [])),
} as const;
