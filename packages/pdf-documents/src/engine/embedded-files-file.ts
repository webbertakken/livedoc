// The embedded files changed in Editing, in the file (docs/specs/035-pdf-documents/document-tools.md "An embedded file
// in the file"): the stored file's named by their places in the EmbeddedFiles name tree, counted as the reader counts
// them; a rename or a description set on the file specification, the stream untouched; a file added or deleted writing
// the tree anew as one node, sorted by key. Written as an addition, with the writer.
import {
  PdfArray,
  PdfDict,
  PdfName,
  PdfNumber,
  PdfRef,
  PdfStream,
  PdfString,
  type PDF,
  type PdfObject,
} from '@libpdf/core';
import type { EmbeddedFileId } from '../embedded-file';
import {
  EmbeddedFileEntries,
  type AddedEmbeddedFile,
  type EmbeddedFileEntry,
} from '../embedded-file-entry';
import { PdfDate } from '../pdf-date';

/** What writing the embedded files did; `lost`, those named that the file or the blobs handed in do not hold. */
export type EmbeddedFilesWritten = {
  readonly added: number;
  readonly renamed: number;
  readonly removed: number;
  readonly lost: number;
};

/** The depth a name tree is read to, as the reader reads it. */
const NAME_TREE_MAX_DEPTH = 32;

/** One pair of the tree: its key as written and its value, maybe a reference. */
type Pair = { readonly key: PdfObject; readonly value: PdfObject };

const resolved = (pdf: PDF, value: PdfObject | undefined): PdfObject | null | undefined =>
  value instanceof PdfRef ? pdf.getObject(value) : value;

const dictOf = (pdf: PDF, value: PdfObject | undefined): PdfDict | null => {
  const read = resolved(pdf, value);
  return read instanceof PdfDict ? read : null;
};

const arrayOf = (pdf: PDF, value: PdfObject | undefined): PdfArray | null => {
  const read = resolved(pdf, value);
  return read instanceof PdfArray ? read : null;
};

/**
 * Every pair of the tree in the reader's order: a node's `Names` read before its `Kids`, to the reader's depth, each
 * node once. An odd last entry of a `Names` is no pair, as the reader counts.
 */
export function namePairs(pdf: PDF, root: PdfDict): Pair[] {
  const pairs: Pair[] = [];
  const seen = new Set<PdfDict>();
  const walk = (node: PdfDict, depth: number): void => {
    if (depth > NAME_TREE_MAX_DEPTH || seen.has(node)) return;
    seen.add(node);
    const names = arrayOf(pdf, node.get('Names'));
    if (names) {
      for (let at = 0; at + 1 < names.length; at += 2)
        pairs.push({ key: names.at(at)!, value: names.at(at + 1)! });
      return;
    }
    const kids = arrayOf(pdf, node.get('Kids'));
    for (let at = 0; at < (kids?.length ?? 0); at += 1) {
      const kid = dictOf(pdf, kids!.at(at));
      if (kid) walk(kid, depth + 1);
    }
  };
  walk(root, 0);
  return pairs;
}

const textOf = (key: PdfObject): string => (key instanceof PdfString ? key.asString() : '');

/** A key not among `taken`: the name, else " (2)", " (3)" and on before its ending. */
function freeKey(name: string, taken: Set<string>): string {
  if (!taken.has(name)) return name;
  const dot = name.lastIndexOf('.');
  const [stem, ending] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
  for (let n = 2; ; n += 1) {
    const key = `${stem} (${n})${ending}`;
    if (!taken.has(key)) return key;
  }
}

/** An added file as a file specification of its own, its stream its bytes, dated when it was added. */
function fileSpecOf(pdf: PDF, file: AddedEmbeddedFile, bytes: Uint8Array): PdfRef {
  const date = PdfString.fromString(PdfDate.write(file.added));
  const stream = PdfStream.fromDict(
    {
      Type: PdfName.of('EmbeddedFile'),
      ...(file.type ? { Subtype: PdfName.of(file.type) } : {}),
      Params: PdfDict.of({
        Size: PdfNumber.of(bytes.byteLength),
        CreationDate: date,
        ModDate: date,
      }),
    },
    bytes,
  );
  return pdf.register(
    PdfDict.of({
      Type: PdfName.of('Filespec'),
      F: PdfString.fromString(file.name),
      UF: PdfString.fromString(file.name),
      ...(file.description ? { Desc: PdfString.fromString(file.description) } : {}),
      EF: PdfDict.of({ F: pdf.register(stream) }),
    }),
  );
}

/**
 * Writes the embedded files changed (document-tools.md "An embedded file in the file"), the added ones' bytes by their
 * keys in `bytes`; null where nothing was changed.
 */
export function writeEmbeddedFiles(
  pdf: PDF,
  entries: ReadonlyMap<EmbeddedFileId, EmbeddedFileEntry>,
  bytes: ReadonlyMap<string, Uint8Array>,
): EmbeddedFilesWritten | null {
  if (entries.size === 0) return null;
  const catalog = pdf.getCatalog();
  const names = dictOf(pdf, catalog.get('Names'));
  const root = names ? dictOf(pdf, names.get('EmbeddedFiles')) : null;
  const pairs = root ? namePairs(pdf, root) : [];
  let renamed = 0;
  let lost = 0;
  const gone = new Set<number>();
  for (const [id, entry] of entries) {
    const place = EmbeddedFileEntries.placeOf(id);
    if (place === null) continue;
    const pair = pairs[place];
    const spec = pair ? dictOf(pdf, pair.value) : null;
    if (!spec) {
      lost += 1;
      continue;
    }
    if ('removed' in entry) {
      gone.add(place);
      continue;
    }
    if ('file' in entry) continue;
    if (entry.name !== undefined) {
      spec.set('F', PdfString.fromString(entry.name));
      spec.set('UF', PdfString.fromString(entry.name));
      for (const key of ['DOS', 'Mac', 'Unix']) spec.delete(key);
    }
    if (entry.description) spec.set('Desc', PdfString.fromString(entry.description));
    else if (entry.description === '') spec.delete('Desc');
    renamed += 1;
  }
  const added = [...entries]
    .flatMap(([id, entry]) => (EmbeddedFileEntries.isAdded(entry) ? [{ id, entry }] : []))
    .sort((a, b) => a.entry.added - b.entry.added || (a.id < b.id ? -1 : 1));
  const addable = added.filter(({ entry }) => bytes.has(entry.file));
  lost += added.length - addable.length;
  if (gone.size + addable.length > 0) {
    // A pair whose value is written directly in its node is moved to an object of its own, so the new node can name
    // it; a key that is no string is kept as it is written.
    const standing: [PdfObject, PdfRef][] = pairs.flatMap((pair, at) =>
      gone.has(at)
        ? []
        : [[pair.key, pair.value instanceof PdfRef ? pair.value : pdf.register(pair.value)]],
    );
    const taken = new Set(standing.map(([key]) => textOf(key)));
    for (const { entry } of addable) {
      const key = freeKey(entry.name, taken);
      taken.add(key);
      standing.push([PdfString.fromString(key), fileSpecOf(pdf, entry, bytes.get(entry.file)!)]);
    }
    standing.sort(([a], [b]) => (textOf(a) < textOf(b) ? -1 : textOf(a) > textOf(b) ? 1 : 0));
    const home = names ?? PdfDict.of({});
    if (!names) catalog.set('Names', home);
    if (standing.length === 0) home.delete('EmbeddedFiles');
    else
      home.set('EmbeddedFiles', pdf.register(PdfDict.of({ Names: new PdfArray(standing.flat()) })));
  }
  return { added: addable.length, renamed, removed: gone.size, lost };
}
