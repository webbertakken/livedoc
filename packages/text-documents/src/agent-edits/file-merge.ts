// A text document file changed here and in LiveDoc, merged (docs/specs/027-repositories/native-files.md "A text
// document", both moved): a three-way merge of the base, the tab as it stands and the file: its styles, then its body
// as a container (merge-container.ts): text, tables, objects and formatting. What only the file changed is taken; what
// both changed differently keeps LiveDoc's and is noted with the file's; every other change of the file is listed, not
// applied. One transaction by a client of its own, so it is relayed as an editor's and reverted as any changeset is.
import * as Y from 'yjs';
import { TEXT_STYLE_MARK } from '../live/live-names';
import { liveMediaOf, readLiveDocument } from '../live/live-read';
import { tabFragment } from '../live/live-root';
import { paragraphElementsOf } from '../live/live-tables';
import { liveTabList } from '../live/live-tabs';
import type { TextDocumentCommentAuthor } from '../live/live-threads';
import type { TextDocument, TextDocumentFormat } from '../model/text-document';
import { TextDocumentState } from '../text-document-state';
import { UndoSteps } from '@livedoc/live-updates';
import { AGENT_TEXT_ORIGIN, type TextChangesetApplied } from './apply';
import { elementCarrier, type MergeCarrier } from './carry-element';
import { formatCarrier } from './format-carrier';
import { mergeComments } from './merge-comments';
import { mergeContainer, type MergeContext } from './merge-container';
import { sideNamesOf, type SideNames } from './merge-normal';
import { mergedLines, noteConflicts, type MergeConflict, type MergeNote } from './merge-notes';
import type { RemovedReply } from './resolve-by-sync';
import { mergeStyles, type StyleConflict } from './merge-styles';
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

export type FileMerged = TextChangesetApplied & {
  readonly conflicts: readonly MergeConflict[];
  readonly unapplied: readonly UnappliedChange[];
  /** Threads the file removed, resolved in the tab rather than deleted. */
  readonly threadsResolved: number;
  /** Replies the file removed, gone from the tab too, as the report names them. */
  readonly repliesRemoved: readonly RemovedReply[];
};

/** The tab's first paragraph using the style (its own, or a run's character style); else its first paragraph. */
function firstUserOf(fragment: Y.XmlFragment, names: SideNames, name: string): Y.XmlElement | null {
  const list = paragraphElementsOf(fragment);
  const named = (id: unknown) => typeof id === 'string' && names.styles.get(id)?.name === name;
  return (
    list.find(
      (p) =>
        named(p.getAttribute('style')) ||
        p
          .toArray()
          .some(
            (n) =>
              n instanceof Y.XmlText &&
              (n.toDelta() as { attributes?: Record<string, { id?: unknown }> }[]).some((op) =>
                named(op.attributes?.[TEXT_STYLE_MARK]?.id),
              ),
          ),
    ) ??
    list[0] ??
    null
  );
}

function styleNotes(
  fragment: Y.XmlFragment,
  names: SideNames,
  conflicts: readonly StyleConflict[],
): MergeNote[] {
  return conflicts.map(({ style, words }) => ({
    element: firstUserOf(fragment, names, style),
    text: `the style ${style}: ${words}`,
    kind: 'formatting',
  }));
}

const fragmentOf = (doc: Y.Doc) => tabFragment(doc, liveTabList(doc)[0]!.id);

/** The tab merged with the file; the state itself is never changed. */
export function mergeFileText(input: FileMergeInput): FileMerged {
  const doc = TextDocumentState.loadStanding(input.state);
  const fileDoc = TextDocumentState.load([TextDocumentState.fromDocument(input.file)]);
  const baseDoc = input.base
    ? TextDocumentState.load([TextDocumentState.fromDocument(input.base)])
    : null;
  try {
    const tab = liveTabList(doc)[0]!.id;
    const fragment = fragmentOf(doc);
    const fileFragment = fragmentOf(fileDoc);
    const fileModel = readLiveDocument(fileDoc, input.format);
    const baseModel = baseDoc ? readLiveDocument(baseDoc, input.format) : null;
    const oursModel = readLiveDocument(doc, input.format);
    const before = Y.snapshot(doc);
    const updates: Uint8Array[] = [];
    doc.on('update', (update: Uint8Array) => updates.push(update));
    const format = formatCarrier(doc, input.format, fileModel);
    const carrier: MergeCarrier = {
      ...format,
      ...elementCarrier(doc, format, fileModel, baseModel),
    };
    const ctx: MergeContext = {
      carrier,
      media: {
        base: baseModel?.media ?? {},
        ours: (key) => liveMediaOf(doc, key),
        file: fileModel.media ?? {},
      },
      names: {
        base: sideNamesOf(baseModel ?? oursModel),
        file: sideNamesOf(fileModel),
        ours: sideNamesOf(oursModel),
      },
      touched: new Set(),
      notes: [],
      leftovers: [],
      fileNumbers: new Map(paragraphElementsOf(fileFragment).map((p, i) => [p, i + 1])),
      baseless: !baseDoc,
      removed: 0,
      removedTables: 0,
    };
    let noted: ReturnType<typeof noteConflicts> = { conflicts: [], threads: [], lines: [] };
    let styleLines: readonly string[] = [];
    let comments: ReturnType<typeof mergeComments> = {
      threads: [],
      lines: [],
      notes: [],
      leftovers: [],
      threadsResolved: 0,
      repliesRemoved: [],
    };
    doc.transact(() => {
      const styles = baseModel
        ? mergeStyles({ base: baseModel, ours: oursModel, file: fileModel, carrier })
        : { results: [], conflicts: [] };
      styleLines = styles.results;
      mergeContainer(ctx, {
        base: baseDoc ? fragmentOf(baseDoc) : fragment,
        ours: fragment,
        file: fileFragment,
      });
      ctx.notes.push(...styleNotes(fragment, carrier.oursNames(), styles.conflicts));
      if (baseDoc) {
        comments = mergeComments({
          ...input,
          doc,
          base: baseDoc,
          file: fileDoc,
          fileNumbers: ctx.fileNumbers,
        });
        ctx.notes.push(...comments.notes);
        ctx.leftovers.push(...comments.leftovers);
      }
      noted = noteConflicts({ ...input, doc, tab, fragment }, ctx.notes);
    }, AGENT_TEXT_ORIGIN);
    const unapplied = [
      ...unappliedChanges(baseDoc ?? doc, fileDoc, input.format, { merged: !!baseDoc }),
      ...ctx.leftovers,
    ];
    const seen = new Set<string>();
    const touched = paragraphElementsOf(fragment).flatMap((el, i) =>
      ctx.touched.has(el) ? [i + 1] : [],
    );
    const results = [
      ...carrier.addedStyles().map((name) => `added style "${name}"`),
      ...styleLines,
      ...mergedLines(touched),
      ...(ctx.removed > 0
        ? [`removed ${ctx.removed} paragraph${ctx.removed === 1 ? '' : 's'}`]
        : []),
      ...(ctx.removedTables > 0
        ? [`removed ${ctx.removedTables} table${ctx.removedTables === 1 ? '' : 's'}`]
        : []),
      ...comments.lines,
      ...noted.lines,
    ];
    return {
      ok: true,
      documentTab: tab,
      results: results.length > 0 ? results : ['nothing to merge'],
      update: updates.length > 0 ? Y.mergeUpdates(updates) : null,
      step: UndoSteps.between(before, Y.snapshot(doc)),
      threads: [...comments.threads, ...noted.threads],
      threadsResolved: comments.threadsResolved,
      repliesRemoved: comments.repliesRemoved,
      conflicts: noted.conflicts,
      unapplied: unapplied.filter((item) => {
        const key = `${item.kind}·${item.paragraph ?? ''}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      }),
    };
  } finally {
    doc.destroy();
    fileDoc.destroy();
    baseDoc?.destroy();
  }
}
