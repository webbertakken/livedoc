// A text document file changed here and in LiveDoc, merged (docs/specs/027-repositories/native-files.md "A text
// document", both moved): a three-way merge of the base, the tab as it stands and the file, of the styles and the
// defaults, then the text (merge-text.ts), then the formatting of every paragraph all three still hold
// (merge-formatting.ts). What only the file changed is taken; what both changed differently keeps LiveDoc's and is
// noted with the file's; every other change of the file is listed, not applied. One transaction by a client of its
// own, so it is relayed as an editor's and reverted as any changeset is.
import * as Y from 'yjs';
import { TEXT_STYLE_MARK } from '../live/live-names';
import { readLiveDocument } from '../live/live-read';
import { tabFragment } from '../live/live-root';
import { paragraphElementsOf } from '../live/live-tables';
import { liveTabList } from '../live/live-tabs';
import type { TextDocumentCommentAuthor } from '../live/live-threads';
import type { TextDocument, TextDocumentFormat } from '../model/text-document';
import { TextDocumentState } from '../text-document-state';
import { UndoSteps } from '../versions/undo-step';
import { AGENT_TEXT_ORIGIN, type TextChangesetApplied } from './apply';
import { formatCarrier, type FormatCarrier } from './format-carrier';
import {
  formattedOtherwise,
  mergeFormatting,
  type FormattingTriple,
  type SideParagraph,
} from './merge-formatting';
import { sideNamesOf, type SideNames } from './merge-normal';
import { mergedLines, noteConflicts, type MergeConflict, type MergeNote } from './merge-notes';
import { mergeSequences } from './merge-sequences';
import { mergeUnitsOf, pairWithBase, sameUnit, type MergeUnit } from './merge-side';
import { mergeStyles, type StyleConflict } from './merge-styles';
import { settleConflict, takeTheirs, type TextPass } from './merge-text';
import { numbersOf, unappliedChanges, type UnappliedChange } from './unapplied-changes';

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
};

const fragmentOf = (doc: Y.Doc) => tabFragment(doc, liveTabList(doc)[0]!.id);

type Side = { readonly units: readonly MergeUnit[]; readonly names: SideNames };

/** The paragraphs one base paragraph still is in the tab and in the file, as base index → [ours, file] units. */
function stillHeld(base: Side, ours: Side, file: Side) {
  const toOurs = pairWithBase(base.units, ours.units);
  const toFile = pairWithBase(base.units, file.units);
  const both: [MergeUnit, MergeUnit, MergeUnit][] = [];
  const fileOnly: [MergeUnit, MergeUnit][] = [];
  base.units.forEach((unit, i) => {
    const [o, f] = [toOurs.get(i), toFile.get(i)];
    if (unit.kind !== 'paragraph' || f === undefined) return;
    if (o === undefined) fileOnly.push([unit, file.units[f]!]);
    else both.push([unit, ours.units[o]!, file.units[f]!]);
  });
  return { both, fileOnly };
}

/** Each list the file shares with the tab, as a paragraph both hold in a list says. */
function pairLists(carrier: FormatCarrier, both: readonly [MergeUnit, MergeUnit, MergeUnit][]) {
  for (const [, o, f] of both) {
    const [ol, fl] = [o.element.getAttribute('list'), f.element.getAttribute('list')] as unknown[];
    if (ol && fl) carrier.pairList((fl as { id: string }).id, (ol as { id: string }).id);
  }
}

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
    const fileModel = readLiveDocument(fileDoc, input.format);
    const baseModel = baseDoc ? readLiveDocument(baseDoc, input.format) : null;
    const ours: Side = {
      units: mergeUnitsOf(fragment),
      names: sideNamesOf(readLiveDocument(doc, input.format)),
    };
    const theirs: Side = {
      units: mergeUnitsOf(fragmentOf(fileDoc)),
      names: sideNamesOf(fileModel),
    };
    const base: Side = baseDoc
      ? { units: mergeUnitsOf(fragmentOf(baseDoc)), names: sideNamesOf(baseModel!) }
      : ours;
    const held = baseDoc ? stillHeld(base, ours, theirs) : { both: [], fileOnly: [] };
    const fileNumbers = numbersOf(fragmentOf(fileDoc), theirs.units);
    const unapplied = [
      ...unappliedChanges(baseDoc ?? doc, fileDoc, input.format, { formatting: !baseDoc }),
      // Formatting the file gave a paragraph LiveDoc removed.
      ...held.fileOnly.flatMap(([b, f]): UnappliedChange[] =>
        formattedOtherwise(
          { element: b.element, names: base.names },
          { element: f.element, names: theirs.names },
        )
          ? [{ kind: 'formatting', paragraph: fileNumbers.get(f)! }]
          : [],
      ),
    ];
    // Baseless: every stretch where the file differs from LiveDoc is LiveDoc's, the file's noted.
    const chunks = mergeSequences(base.units, ours.units, theirs.units, sameUnit).map((c) =>
      !baseDoc && c.kind === 'theirs' ? { ...c, kind: 'conflict' as const } : c,
    );
    const before = Y.snapshot(doc);
    const updates: Uint8Array[] = [];
    doc.on('update', (update: Uint8Array) => updates.push(update));
    const carrier = formatCarrier(doc, input.format, fileModel);
    pairLists(carrier, held.both);
    const p: TextPass = {
      fragment,
      base: base.units,
      ours: ours.units,
      theirs: theirs.units,
      carrier,
      touched: new Set(),
      notes: [],
      removed: 0,
    };
    let noted: ReturnType<typeof noteConflicts> = { conflicts: [], threads: [], lines: [] };
    let styleLines: readonly string[] = [];
    doc.transact(() => {
      const styles = baseModel
        ? mergeStyles({
            base: baseModel,
            ours: readLiveDocument(doc, input.format),
            file: fileModel,
            carrier,
          })
        : { results: [], conflicts: [] };
      styleLines = styles.results;
      for (const chunk of chunks)
        if (chunk.kind === 'theirs') takeTheirs(p, chunk);
        else if (chunk.kind === 'conflict') settleConflict(p, chunk, !baseDoc);
      const oursNames = sideNamesOf(readLiveDocument(doc, input.format));
      const alive = new Set(fragment.toArray());
      const side = (unit: MergeUnit, names: SideNames): SideParagraph => ({
        element: unit.element,
        names,
      });
      for (const [b, o, f] of held.both) {
        if (!alive.has(o.element)) continue;
        const triple: FormattingTriple = {
          base: side(b, base.names),
          ours: side(o, oursNames),
          file: side(f, theirs.names),
        };
        const merged = mergeFormatting(triple, carrier);
        if (merged.changed) p.touched.add(o.element);
        if (merged.conflicts.length > 0)
          p.notes.push({
            element: o.element,
            text: `formatting: ${merged.conflicts.join('; ')}`,
            kind: 'formatting',
          });
      }
      p.notes.push(...styleNotes(fragment, oursNames, styles.conflicts));
      noted = noteConflicts({ ...input, doc, tab, fragment }, p.notes);
    }, AGENT_TEXT_ORIGIN);
    const list = paragraphElementsOf(fragment);
    const touched = list.flatMap((el, i) => (p.touched.has(el) ? [i + 1] : []));
    const results = [
      ...carrier.addedStyles().map((name) => `added style "${name}"`),
      ...styleLines,
      ...mergedLines(touched),
      ...(p.removed > 0 ? [`removed ${p.removed} paragraph${p.removed === 1 ? '' : 's'}`] : []),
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
