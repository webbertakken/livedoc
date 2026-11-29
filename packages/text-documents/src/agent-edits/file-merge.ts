// A text document file changed here and in LiveDoc, merged by its text (docs/specs/027-repositories/native-files.md
// "A text document", both moved): a three-way merge of the base, the tab as it stands and the file, by paragraph, then
// by character inside a paragraph both changed. What only the file changed is taken; a stretch both changed
// differently keeps LiveDoc's text and is noted with the file's; every other change of the file is listed, not applied.
// One transaction by a client of its own, so it is relayed as an editor's and reverted as any changeset is.
import * as Y from 'yjs';
import { diffSequences, editsWithin } from '../compare/compare-diff';
import { PARAGRAPH } from '../live/live-names';
import { tabFragment } from '../live/live-root';
import { paragraphElementsOf } from '../live/live-tables';
import { liveTabList } from '../live/live-tabs';
import {
  LiveThreads,
  TEXT_DOCUMENT_COMMENT_TEXT_MAX,
  TEXT_DOCUMENT_THREADS_MAX,
  type TextDocumentCommentAuthor,
} from '../live/live-threads';
import { ParagraphRefs } from '../model/paragraph-refs';
import type { TextDocument, TextDocumentFormat } from '../model/text-document';
import { TextDocumentState } from '../text-document-state';
import { UndoSteps } from '../versions/undo-step';
import { AGENT_TEXT_ORIGIN, type TextChangesetApplied } from './apply';
import {
  mergeUnitsOf,
  OBJECT_CHARACTER,
  pairParagraphs,
  paragraphText,
  sameUnit,
  type MergeUnit,
} from './merge-side';
import { mergeSequences, type MergeChunk } from './merge-sequences';
import { replaceParagraphText } from './paragraph-text';
import { unappliedChanges, type UnappliedChange } from './unapplied-changes';

export type FileMergeInput = {
  /** The tab's state as it stands. */
  readonly state: readonly Uint8Array[];
  readonly format: TextDocumentFormat;
  /** The file read into a model, as File › Open reads it. */
  readonly file: TextDocument;
  /** The file as it was when the tab last matched it; null when no base was found (a baseless merge). */
  readonly base: TextDocument | null;
  /** The file's path, as its notes name it. */
  readonly path: string;
  /** The person syncing, the author of the notes. */
  readonly author: TextDocumentCommentAuthor & { readonly key: string };
  readonly now: number;
  readonly newId: () => string;
};

/** A stretch both sides changed differently: LiveDoc's paragraph holding its note. */
export type MergeConflict = { readonly paragraph: number };

export type FileMerged = TextChangesetApplied & {
  readonly conflicts: readonly MergeConflict[];
  readonly unapplied: readonly UnappliedChange[];
};

/** A note's words: "Not applied from <path>: <the file's text>", cut to a comment's length. */
export function mergeNoteText(path: string, text: string): string {
  const full = `Not applied from ${path}: ${text}`;
  return full.length <= TEXT_DOCUMENT_COMMENT_TEXT_MAX
    ? full
    : `${full.slice(0, TEXT_DOCUMENT_COMMENT_TEXT_MAX - 1)}…`;
}

/** A stretch of a text replaced: `[from, to)` in UTF-16 and the text that takes its place. */
type TextEdit = { readonly from: number; readonly to: number; readonly text: string };

const holdsObject = (text: string) => text.includes(OBJECT_CHARACTER);

/** UTF-16 offsets of each code point of `points`, and the end. */
function offsetsOf(points: readonly string[]): number[] {
  const offsets = [0];
  for (const p of points) offsets.push(offsets.at(-1)! + p.length);
  return offsets;
}

/** The edits that read `from` as `to`, by code point; a stretch touching an object is left out. */
function textEdits(from: string, to: string): TextEdit[] {
  const [a, b] = [[...from], [...to]];
  const at = offsetsOf(a);
  const edits: TextEdit[] = [];
  let open: { from: number; to: number; text: string } | null = null;
  let position = 0;
  const close = () => {
    if (open && !holdsObject(from.slice(open.from, open.to)) && !holdsObject(open.text))
      edits.push(open);
    open = null;
  };
  for (const op of diffSequences(
    a,
    b,
    (x, y) => x === y,
    editsWithin(Math.max(a.length, b.length)),
  )) {
    if (op.kind === 'same') {
      close();
      position = at[op.a + 1]!;
      continue;
    }
    open ??= { from: position, to: position, text: '' };
    if (op.kind === 'delete') {
      open.to = at[op.a + 1]!;
      position = open.to;
    } else open.text += b[op.b]!;
  }
  close();
  return edits;
}

/** A paragraph both sides changed, merged by character; null when a stretch of it conflicts. */
function characterEdits(base: string, ours: string, theirs: string): TextEdit[] | null {
  const [b, o, t] = [[...base], [...ours], [...theirs]];
  const at = offsetsOf(o);
  const edits: TextEdit[] = [];
  for (const chunk of mergeSequences(b, o, t, (x, y) => x === y)) {
    if (chunk.kind === 'conflict') return null;
    if (chunk.kind !== 'theirs') continue;
    const was = b.slice(chunk.base.from, chunk.base.to).join('');
    const text = t.slice(chunk.theirs.from, chunk.theirs.to).join('');
    if (holdsObject(was) || holdsObject(text)) continue;
    edits.push({ from: at[chunk.ours.from]!, to: at[chunk.ours.to]!, text });
  }
  return edits;
}

function applyEdits(paragraph: Y.XmlElement, edits: readonly TextEdit[]): void {
  for (const edit of [...edits].reverse())
    replaceParagraphText(paragraph, edit.from, edit.to, edit.text);
}

/** A paired unit's text: pairs are paragraphs. */
const textOf = (unit: MergeUnit): string => (unit.kind === 'paragraph' ? unit.text : '');

const withoutObjects = (text: string) => text.split(OBJECT_CHARACTER).join('');

type Merge = {
  readonly fragment: Y.XmlFragment;
  readonly base: readonly MergeUnit[];
  readonly ours: readonly MergeUnit[];
  readonly theirs: readonly MergeUnit[];
  readonly touched: Set<Y.XmlElement>;
  readonly notes: { element: Y.XmlElement | null; text: string }[];
  removed: number;
};

/** The paragraph before `index` among the fragment's children, if any. */
function paragraphBefore(fragment: Y.XmlFragment, index: number): Y.XmlElement | null {
  const children = fragment.toArray();
  for (let i = index - 1; i >= 0; i--) {
    const node = children[i];
    if (node instanceof Y.XmlElement && node.nodeName === PARAGRAPH) return node;
  }
  return null;
}

/** A paragraph only the file holds, after `after` (first when null), in the style of the paragraph before it. */
function addParagraph(
  m: Merge,
  after: Y.XmlElement | null,
  unit: MergeUnit & { kind: 'paragraph' },
) {
  const index = after ? m.fragment.toArray().indexOf(after) + 1 : 0;
  const element = new Y.XmlElement(PARAGRAPH);
  const style =
    paragraphBefore(m.fragment, index)?.getAttribute('style') ?? unit.element.getAttribute('style');
  if (style !== undefined) element.setAttribute('style', style);
  const text = withoutObjects(unit.text);
  if (text !== '') {
    const run = new Y.XmlText();
    run.insert(0, text);
    element.insert(0, [run]);
  }
  m.fragment.insert(index, [element]);
  m.touched.add(element);
  return element;
}

/** A stretch only the file changed: its paragraphs' text changes, removals and additions applied. */
function takeTheirs(m: Merge, chunk: MergeChunk): void {
  const base = m.base.slice(chunk.base.from, chunk.base.to);
  const ours = m.ours.slice(chunk.ours.from, chunk.ours.to);
  const theirs = m.theirs.slice(chunk.theirs.from, chunk.theirs.to);
  const pairs = pairParagraphs(base, theirs);
  const pairedOf = new Map(pairs.map(([i, j]) => [j, i]));
  const pairedBase = new Set(pairs.map(([i]) => i));
  let after: Y.XmlElement | null = m.ours[chunk.ours.from - 1]?.element ?? null;
  for (let j = 0; j < theirs.length; j++) {
    const unit = theirs[j]!;
    const i = pairedOf.get(j);
    if (i !== undefined) {
      // Ours reads as the base here, unit for unit.
      const element = ours[i]!.element;
      const edits = textEdits(textOf(base[i]!), textOf(unit));
      if (edits.length > 0) {
        applyEdits(element, edits);
        m.touched.add(element);
      }
      after = element;
    } else if (unit.kind === 'paragraph') after = addParagraph(m, after, unit);
  }
  base.forEach((unit, i) => {
    if (pairedBase.has(i) || unit.kind !== 'paragraph') return;
    const element = ours[i]!.element;
    if (holdsObject(unit.text)) {
      // Its objects stay (listed as not applied); its words go.
      applyEdits(element, textEdits(unit.text, unit.text.replace(/[^\uFFFC]/gu, '')));
      m.touched.add(element);
    } else {
      m.fragment.delete(m.fragment.toArray().indexOf(element), 1);
      m.touched.delete(element);
      m.removed++;
    }
  });
}

/** A stretch both changed: merged by character when it is one paragraph each side, else LiveDoc's kept and noted. */
function settleConflict(m: Merge, chunk: MergeChunk, baseless: boolean): void {
  const base = m.base.slice(chunk.base.from, chunk.base.to);
  const ours = m.ours.slice(chunk.ours.from, chunk.ours.to);
  const theirs = m.theirs.slice(chunk.theirs.from, chunk.theirs.to);
  const one = (units: readonly MergeUnit[]) =>
    units.length === 1 && units[0]!.kind === 'paragraph' ? units[0]! : null;
  const [b, o, t] = [one(base), one(ours), one(theirs)];
  if (!baseless && b && o && t) {
    const edits = characterEdits(b.text, o.text, t.text);
    if (edits) {
      if (edits.length > 0) {
        applyEdits(o.element, edits);
        m.touched.add(o.element);
      }
      return;
    }
  }
  const words = theirs.flatMap((u) => (u.kind === 'paragraph' ? [withoutObjects(u.text)] : []));
  const text = words.length > 0 ? words.join('\n') : 'removed';
  const own = ours.find((u) => u.kind === 'paragraph');
  const index = own
    ? null
    : chunk.ours.from > 0
      ? m.fragment.toArray().indexOf(m.ours[chunk.ours.from - 1]!.element) + 1
      : 0;
  const element =
    own?.element ??
    paragraphBefore(m.fragment, index!) ??
    (m.fragment.toArray().find((n) => n instanceof Y.XmlElement && n.nodeName === PARAGRAPH) as
      Y.XmlElement | undefined) ??
    null;
  m.notes.push({ element, text });
}

/** Each stretch of touched paragraphs, as `merged ¶a..¶b`, by their numbers once merged. */
function mergedLines(numbers: readonly number[]): string[] {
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

/** Notes each conflict once: a thread on its paragraph unless one with the same words is already in the tab. */
function noteConflicts(
  doc: Y.Doc,
  input: FileMergeInput,
  tab: string,
  m: Merge,
): { conflicts: MergeConflict[]; threads: string[]; lines: string[] } {
  const existing = LiveThreads.read(doc);
  const said = new Set(existing.filter((t) => t.tab === tab).map((t) => t.comments[0]?.text));
  let room = TEXT_DOCUMENT_THREADS_MAX - existing.length;
  const conflicts: MergeConflict[] = [];
  const threads: string[] = [];
  const lines: string[] = [];
  const numbers = new Map(paragraphElementsOf(m.fragment).map((p, i) => [p, i + 1]));
  for (const note of m.notes) {
    const paragraph = note.element ? (numbers.get(note.element) ?? 1) : 1;
    conflicts.push({ paragraph });
    const text = mergeNoteText(input.path, note.text);
    if (!note.element || said.has(text) || room <= 0) continue;
    said.add(text);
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

const fragmentOf = (doc: Y.Doc) => tabFragment(doc, liveTabList(doc)[0]!.id);

/** The tab merged with the file; the state itself is never changed. */
export function mergeFileText(input: FileMergeInput): FileMerged {
  const doc = TextDocumentState.load(input.state);
  const fileDoc = TextDocumentState.load([TextDocumentState.fromDocument(input.file)]);
  const baseDoc = input.base
    ? TextDocumentState.load([TextDocumentState.fromDocument(input.base)])
    : null;
  try {
    const tab = liveTabList(doc)[0]!.id;
    const fragment = fragmentOf(doc);
    const ours = mergeUnitsOf(fragment);
    const theirs = mergeUnitsOf(fragmentOf(fileDoc));
    const base = baseDoc ? mergeUnitsOf(fragmentOf(baseDoc)) : ours;
    const unapplied = unappliedChanges(baseDoc ?? doc, fileDoc, input.format);
    // Baseless: every stretch where the file differs from LiveDoc is LiveDoc's, the file's noted.
    const chunks = mergeSequences(base, ours, theirs, sameUnit).map((c) =>
      !baseDoc && c.kind === 'theirs' ? { ...c, kind: 'conflict' as const } : c,
    );
    const before = Y.snapshot(doc);
    const updates: Uint8Array[] = [];
    doc.on('update', (update: Uint8Array) => updates.push(update));
    const m: Merge = { fragment, base, ours, theirs, touched: new Set(), notes: [], removed: 0 };
    let noted: ReturnType<typeof noteConflicts> = { conflicts: [], threads: [], lines: [] };
    doc.transact(() => {
      for (const chunk of chunks)
        if (chunk.kind === 'theirs') takeTheirs(m, chunk);
        else if (chunk.kind === 'conflict') settleConflict(m, chunk, !baseDoc);
      noted = noteConflicts(doc, input, tab, m);
    }, AGENT_TEXT_ORIGIN);
    const list = paragraphElementsOf(fragment);
    const touched = list.flatMap((p, i) => (m.touched.has(p) ? [i + 1] : []));
    const results = [
      ...mergedLines(touched),
      ...(m.removed > 0 ? [`removed ${m.removed} paragraph${m.removed === 1 ? '' : 's'}`] : []),
      ...noted.lines,
    ];
    return {
      ok: true,
      documentTab: tab,
      results: results.length > 0 ? results : ['nothing to merge'],
      update: updates.length > 0 ? Y.mergeUpdates(updates) : null,
      step: UndoSteps.between(before, Y.snapshot(doc)),
      threads: noted.threads,
      conflicts: noted.conflicts,
      unapplied,
    };
  } finally {
    doc.destroy();
    fileDoc.destroy();
    baseDoc?.destroy();
  }
}
