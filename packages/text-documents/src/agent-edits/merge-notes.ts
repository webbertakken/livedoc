// A merge's lost local values noted (docs/specs/027-repositories/native-files.md "A text document", both moved): each
// on LiveDoc's paragraph as a thread "Not applied from <path>: …" by the person syncing, a note already on that
// paragraph in the same words never added again; and the merge's result lines.
import * as Y from 'yjs';
import { PARAGRAPH } from '../live/live-names';
import { paragraphElementsOf } from '../live/live-tables';
import {
  LiveThreads,
  TEXT_DOCUMENT_COMMENT_TEXT_MAX,
  TEXT_DOCUMENT_THREADS_MAX,
  type TextDocumentCommentAuthor,
} from '../live/live-threads';
import { ParagraphRefs } from '../model/paragraph-refs';
import { AGENT_TEXT_ORIGIN } from './apply';
import { paragraphText } from './merge-side';

/** What a conflict is about: the paragraph's text, or its formatting. */
export type MergeConflictKind = 'text' | 'formatting' | 'table' | 'comment';

/** A stretch both sides changed differently: LiveDoc's paragraph holding its note. */
export type MergeConflict = { readonly paragraph: number; readonly kind: MergeConflictKind };

/** A note to make: on LiveDoc's paragraph (none: the tab holds no paragraph), the file's words after the colon. */
export type MergeNote = {
  readonly element: Y.XmlElement | null;
  readonly text: string;
  readonly kind: MergeConflictKind;
};

/** A note's words: "Not applied from <path>: <the file's text>", cut to a comment's length. */
export function mergeNoteText(path: string, text: string): string {
  const full = `Not applied from ${path}: ${text}`;
  return full.length <= TEXT_DOCUMENT_COMMENT_TEXT_MAX
    ? full
    : `${full.slice(0, TEXT_DOCUMENT_COMMENT_TEXT_MAX - 1)}…`;
}

/** Each stretch of touched paragraphs, as `merged ¶a..¶b`, by their numbers once merged. */
export function mergedLines(numbers: readonly number[]): string[] {
  const lines: string[] = [];
  let start = -1;
  numbers.forEach((n, k) => {
    if (start < 0) start = n;
    if (numbers[k + 1] !== n + 1) {
      lines.push(
        start === n
          ? `merged ${ParagraphRefs.text(n)}`
          : `merged ${ParagraphRefs.text(start)}..${ParagraphRefs.text(n)}`,
      );
      start = -1;
    }
  });
  return lines;
}

/** The paragraph a thread's start stands in, if it still resolves. */
function paragraphOfThread(
  doc: Y.Doc,
  thread: Parameters<typeof LiveThreads.anchor>[1],
): Y.XmlElement | null {
  let type: Y.AbstractType<unknown> | null = LiveThreads.anchor(doc, thread)?.start.type ?? null;
  while (type && !(type instanceof Y.XmlElement && type.nodeName === PARAGRAPH))
    type = type.parent as Y.AbstractType<unknown> | null;
  return type;
}

export type NotesInput = {
  readonly doc: Y.Doc;
  readonly tab: string;
  readonly fragment: Y.XmlFragment;
  readonly path: string;
  readonly author: TextDocumentCommentAuthor & { readonly key: string };
  readonly now: number;
  readonly newId: () => string;
};

/** Notes each conflict once: a thread on its paragraph unless that paragraph already holds one in the same words. */
export function noteConflicts(
  input: NotesInput,
  notes: readonly MergeNote[],
): { conflicts: MergeConflict[]; threads: string[]; lines: string[] } {
  const { doc, tab } = input;
  const existing = LiveThreads.read(doc);
  const said = new Map<Y.XmlElement, Set<string>>();
  const saidOn = (element: Y.XmlElement) => {
    if (!said.has(element)) said.set(element, new Set());
    return said.get(element)!;
  };
  for (const thread of existing.filter((t) => t.tab === tab)) {
    const paragraph = paragraphOfThread(doc, thread);
    if (paragraph) saidOn(paragraph).add(thread.comments[0]?.text ?? '');
  }
  let room = TEXT_DOCUMENT_THREADS_MAX - existing.length;
  const conflicts: MergeConflict[] = [];
  const threads: string[] = [];
  const lines: string[] = [];
  const numbers = new Map(paragraphElementsOf(input.fragment).map((p, i) => [p, i + 1]));
  for (const note of notes) {
    const paragraph = note.element ? (numbers.get(note.element) ?? 1) : 1;
    conflicts.push({ paragraph, kind: note.kind });
    const text = mergeNoteText(input.path, note.text);
    if (!note.element || saidOn(note.element).has(text) || room <= 0) continue;
    saidOn(note.element).add(text);
    room--;
    const run = note.element.toArray().find((n): n is Y.XmlText => n instanceof Y.XmlText);
    const id = input.newId();
    LiveThreads.begin(
      doc,
      {
        id,
        tab,
        ...(run
          ? LiveThreads.anchorFor(run, 0, run.length)
          : LiveThreads.anchorFor(note.element, 0, 0)),
        quote: paragraphText(note.element),
        comment: { id: input.newId(), text, at: input.now, author: { ...input.author } },
      },
      AGENT_TEXT_ORIGIN,
    );
    threads.push(id);
    lines.push(`noted ${ParagraphRefs.text(paragraph)} ${id}`);
  }
  return { conflicts, threads, lines };
}
