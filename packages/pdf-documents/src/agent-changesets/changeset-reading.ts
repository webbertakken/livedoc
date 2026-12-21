// What a changeset finds in a PDF (docs/specs/035-pdf-documents/agents.md "How a changeset is written"): the file read as
// a view reads it, its pages in the live changes' order, each page's text (its recognised words where it has none of
// its own), crop box and turn; every field's places; and the marks only the file holds. A mark lands on the stored
// file's page the order names.
import {
  isReadRefusal,
  openForAgents,
  type PdfAgentReadInput,
  type PdfReadRefused,
} from '../agent-reading';
import type { PdfEngine } from '../engine-contract';
import type { PageField } from '../file-field';
import { PdfLiveChanges } from '../live-changes';
import { PageLabels } from '../page-labels';
import { RecognisedPage } from '../recognised-page';
import type { PdfChangesetInput, PdfChangesetPage } from './apply';
import { readChangesetBoxes } from './text-boxes-read';

/** The file as a changeset finds things in it: what `applyPdfChangeset` takes beside the live changes. */
export type PdfChangesetReading = Pick<
  PdfChangesetInput,
  'pages' | 'fields' | 'fileMarks' | 'storedFile' | 'outline' | 'fileLabels' | 'signed' | 'boxes'
> & {
  /** How many pages the stored file holds. */
  readonly storedPages: number;
};

export type PdfChangesetRead =
  { readonly ok: true; readonly reading: PdfChangesetReading } | PdfReadRefused;

/** Reads the file for a changeset, or names why it cannot be read. */
export async function readPdfForChangeset(
  engine: PdfEngine,
  input: PdfAgentReadInput,
  { textBoxes = false }: { readonly textBoxes?: boolean } = {},
): Promise<PdfChangesetRead> {
  const live = input.liveChanges;
  const stored = await openForAgents(engine, input.stored);
  if (isReadRefusal(stored)) return stored;
  // A replace-text finds words in the stored file's own boxes, read while it is open.
  const textBoxesRead = textBoxes
    ? await readChangesetBoxes(engine, live, stored.names)
    : undefined;
  // The stored file's own bookmarks, label ranges and signatures, which the live changes are made over.
  const outline = (await engine.outline()).items;
  const labelPlaces = await engine.pageLabels();
  const signed = (await engine.signatures()).length > 0;
  const order = input.baked ? PdfLiveChanges.pageOrder(live, stored.names) : [...stored.names];
  const file = input.file === input.stored ? stored : await openForAgents(engine, input.file);
  if (isReadRefusal(file)) return file;
  const indexes = file.names.map((_, index) => index);
  const boxes = await engine.pageBoxes(indexes);
  const recognised = PdfLiveChanges.recognised(live);
  const liveIds = new Set(PdfLiveChanges.marks(live).map((mark) => mark.id));
  const removed = PdfLiveChanges.removed(live);
  const pages: PdfChangesetPage[] = [];
  const fields: PageField[] = [];
  const fileMarks: { id: string; locked: boolean }[] = [];
  for (const index of indexes) {
    const name = order[index] ?? file.names[index]!;
    const own = await engine.pageText(index);
    pages.push({
      name,
      text: RecognisedPage.textOf(own, recognised.get(name) ?? null),
      box: boxes[index]?.crop ?? [0, 0, 0, 0],
      turn: file.turns[index] ?? 0,
    });
    fields.push(...(await engine.fields(index)));
    for (const mark of await engine.fileMarks(index))
      if (!liveIds.has(mark.id) && !removed.has(mark.id) && mark.answers === null)
        fileMarks.push({ id: mark.id, locked: mark.mark?.locked === true });
  }
  return {
    ok: true,
    reading: {
      pages,
      fields,
      fileMarks,
      storedPages: stored.names.length,
      storedFile: {
        names: stored.names,
        turns: new Map(stored.names.map((name, at) => [name, stored.turns[at] ?? 0])),
      },
      outline,
      fileLabels: labelPlaces ? PageLabels.fileStarts(stored.names, labelPlaces) : null,
      signed,
      ...(textBoxesRead ? { boxes: textBoxesRead } : {}),
    },
  };
}
