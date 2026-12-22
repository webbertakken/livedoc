// The text boxes a changeset's replace-text finds words in (docs/specs/035-pdf-documents/agents.md "How a changeset is
// written"; editing-text.md "Find and replace"): each page's own boxes of the stored file, grouped as people have
// grouped and edited them, each with its words as they stand in the live changes. A box added by hand is no page's own
// text, so it is left out. Read from the engine with the stored file open.
import type * as Y from 'yjs';
import type { BoxFormat } from '../text-format';
import type { BoxText } from '../box-text';
import type { PdfEngine } from '../engine-contract';
import { PdfLiveChanges } from '../live-changes';
import type { PageName } from '../page-name';
import { ObjectKey, ObjectName, TextBoxEntry } from '../text-box-entry';
import { TextBoxGrouping, type BoxLines } from '../text-box-grouping';

/** A page's own text box as a changeset finds words in it. */
export type PdfChangesetBox = {
  /** Its lines' fragments, by their index in the stored page's objects. */
  readonly lines: readonly (readonly number[])[];
  /** Its words as they stand: a person's edit of it, else the file's. */
  readonly words: BoxText;
  /** The box's format, where an edit gave it one. */
  readonly format?: BoxFormat;
  /** False where its font maps no characters: it is never typed in. */
  readonly readable: boolean;
};

const pushOnto = (map: Map<PageName, BoxLines[]>, page: PageName, lines: BoxLines) => {
  const list = map.get(page);
  if (list) list.push(lines);
  else map.set(page, [lines]);
};

/** Every page's own text boxes by the stored page's name; the stored file is the one the engine holds open. */
export async function readChangesetBoxes(
  engine: Pick<PdfEngine, 'pageTextBoxes'>,
  doc: Y.Doc,
  names: readonly PageName[],
): Promise<Map<PageName, PdfChangesetBox[]>> {
  const edits = new Map<string, TextBoxEntry>();
  const edited = new Map<PageName, BoxLines[]>();
  for (const { page, object, edit } of PdfLiveChanges.textBoxEdits(doc)) {
    if (edit.kind !== 'text') continue;
    edits.set(ObjectKey.of(page, object), edit);
    pushOnto(edited, page, TextBoxEntry.lines(edit));
  }
  const grouped = new Map<PageName, BoxLines[]>();
  for (const { page, lines } of PdfLiveChanges.textBoxGroups(doc)) pushOnto(grouped, page, lines);

  const read = new Map<PageName, PdfChangesetBox[]>();
  for (const [index, name] of names.entries()) {
    const claims = TextBoxGrouping.claims(edited.get(name) ?? [], grouped.get(name) ?? []);
    const boxes = (await engine.pageTextBoxes(index, claims))?.boxes ?? [];
    read.set(
      name,
      boxes
        .filter((box) => !box.added && box.lines.length > 0)
        .map((box) => {
          const edit = edits.get(ObjectKey.of(name, ObjectName.of(box.lines[0]![0]!)));
          return {
            lines: box.lines,
            words: edit ? TextBoxEntry.text(edit) : box.runs,
            ...(edit?.format ? { format: edit.format } : {}),
            readable: box.readable,
          };
        }),
    );
  }
  return read;
}
