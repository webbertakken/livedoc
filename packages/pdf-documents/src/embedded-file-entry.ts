// The embedded files changed in Editing (docs/specs/035-pdf-documents/document-tools.md "Changing embedded files";
// live-editing-and-storage.md "The layout"): one added by a fresh id, kept as a blob of the document; one of the stored
// file by its place, renamed, described or deleted. Each a `document` entry by its id. Pure: the panel, the digest and
// the bake each read the files standing through here.
import { isBlobKey, type BlobKey } from '@livedoc/document';
import { isRecord } from './header-footer';
import { EmbeddedFile, type EmbeddedFileId, type ListedEmbeddedFile } from './embedded-file';
import { PDF_EMBEDDED_FILE_MAX_BYTES, PDF_NAME_MAX_CHARS, PDF_PROPERTY_MAX_CHARS } from './limits';

/** A file added here: its blob, what it is called and when it was added. */
export type AddedEmbeddedFile = {
  readonly file: BlobKey;
  readonly name: string;
  readonly size: number;
  readonly type: string;
  /** Empty for none. */
  readonly description: string;
  readonly added: number;
};

/** What was changed of a stored file's embedded file: its name, its description (empty: taken away), or both. */
export type EmbeddedFileEdit = { readonly name?: string; readonly description?: string };

export type EmbeddedFileEntry = AddedEmbeddedFile | EmbeddedFileEdit | { readonly removed: true };

/** An embedded file standing: what it says of itself, and where its bytes are read from. */
export type ShownEmbeddedFile = {
  readonly id: EmbeddedFileId;
  readonly file: EmbeddedFile;
  /** `at`: its place in the engine's list of the stored file's; `key`: the blob an added one was kept as. */
  readonly from: { readonly at: number } | { readonly key: BlobKey };
};

const PREFIX = 'embeddedFile:';
const STORED = /^f:(0|[1-9]\d{0,8})$/;
const ADDED = /^n:[A-Za-z0-9_-]{1,64}$/;

const nameOf = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const name = EmbeddedFile.of({ name: value, size: null, type: '', description: '' }).name;
  return name !== '' && value.length <= PDF_NAME_MAX_CHARS ? name : null;
};

const descriptionOf = (value: unknown): string | null =>
  typeof value === 'string' && value.length <= PDF_PROPERTY_MAX_CHARS ? value : null;

const isAdded = (entry: EmbeddedFileEntry): entry is AddedEmbeddedFile => 'file' in entry;

export const EmbeddedFileEntries = {
  /** The `document` entry's key of an embedded file. */
  keyOf: (id: EmbeddedFileId): string => `${PREFIX}${id}`,
  /** The embedded file's id an entry's key names; null for any other key. */
  idOfKey: (key: string): EmbeddedFileId | null => {
    if (!key.startsWith(PREFIX)) return null;
    const id = key.slice(PREFIX.length);
    return STORED.test(id) || ADDED.test(id) ? id : null;
  },
  /** The id of the stored file's embedded file at `place` in its name tree. */
  storedId: (place: number): EmbeddedFileId => `f:${place}`,
  /** The place in the stored file's name tree an id names; null for one added here. */
  placeOf: (id: EmbeddedFileId): number | null => (STORED.test(id) ? Number(id.slice(2)) : null),
  /** A fresh id for a file added now. */
  fresh: (): EmbeddedFileId => `n:${crypto.randomUUID()}`,
  isAdded,
  /** An entry under `id`, within its limits; null where it is none. */
  parseEntry: (id: EmbeddedFileId, value: unknown): EmbeddedFileEntry | null => {
    if (!isRecord(value)) return null;
    const keys = Object.keys(value);
    if (STORED.test(id)) {
      if (value.removed === true) return keys.length === 1 ? { removed: true } : null;
      if (keys.length === 0 || keys.some((key) => key !== 'name' && key !== 'description'))
        return null;
      const name = value.name === undefined ? undefined : nameOf(value.name);
      const description =
        value.description === undefined ? undefined : descriptionOf(value.description);
      if (name === null || description === null) return null;
      return {
        ...(name === undefined ? {} : { name }),
        ...(description === undefined ? {} : { description }),
      };
    }
    if (!ADDED.test(id)) return null;
    const { file, size, type, added } = value;
    const name = nameOf(value.name);
    const description = value.description === undefined ? '' : descriptionOf(value.description);
    if (!isBlobKey(file) || name === null || description === null || typeof type !== 'string')
      return null;
    if (!Number.isSafeInteger(size) || (size as number) < 0) return null;
    if ((size as number) > PDF_EMBEDDED_FILE_MAX_BYTES) return null;
    if (!Number.isSafeInteger(added) || (added as number) < 0) return null;
    const said = EmbeddedFile.of({ name, size: size as number, type, description });
    return {
      file,
      name,
      size: size as number,
      type: said.type,
      description,
      added: added as number,
    };
  },
  /** An added file as its entry holds it: the description only where there is one. */
  written: (added: AddedEmbeddedFile): Readonly<Record<string, unknown>> => {
    const { description, ...rest } = added;
    return description === '' ? rest : { ...rest, description };
  },
  /** The files standing: the stored file's, each as its entry changed it and none deleted, then those added, in the
   *  order added. */
  shown: (
    listed: readonly ListedEmbeddedFile[],
    entries: ReadonlyMap<EmbeddedFileId, EmbeddedFileEntry>,
  ): ShownEmbeddedFile[] => {
    const shown: ShownEmbeddedFile[] = [];
    for (const [at, file] of listed.entries()) {
      const entry = entries.get(file.id);
      if (entry && 'removed' in entry) continue;
      const edit = entry && !isAdded(entry) ? entry : {};
      shown.push({
        id: file.id,
        file: EmbeddedFile.of({
          name: edit.name ?? file.name,
          size: file.size,
          type: file.type,
          description: edit.description ?? file.description,
        }),
        from: { at },
      });
    }
    const added = [...entries].flatMap(([id, entry]) => (isAdded(entry) ? [{ id, entry }] : []));
    added.sort((a, b) => a.entry.added - b.entry.added || (a.id < b.id ? -1 : 1));
    for (const { id, entry } of added)
      shown.push({
        id,
        file: EmbeddedFile.of({
          name: entry.name,
          size: entry.size,
          type: entry.type,
          description: entry.description,
        }),
        from: { key: entry.file },
      });
    return shown;
  },
  /** The entry an edit puts: an added file whole with its new name and description, a stored file's what changed of
   *  it from what the file says. */
  edited: (
    id: EmbeddedFileId,
    entry: EmbeddedFileEntry | undefined,
    own: Pick<EmbeddedFile, 'name' | 'description'> | null,
    change: { readonly name: string; readonly description: string },
  ): EmbeddedFileEntry | null => {
    if (entry && isAdded(entry)) return { ...entry, ...change };
    if (!STORED.test(id) || !own || (entry && 'removed' in entry)) return null;
    return {
      ...(change.name === own.name ? {} : { name: change.name }),
      ...(change.description === own.description ? {} : { description: change.description }),
    };
  },
  /** The blobs the added files are kept as. */
  blobsOf: (entries: ReadonlyMap<EmbeddedFileId, EmbeddedFileEntry>): BlobKey[] =>
    [...entries.values()].flatMap((entry) => (isAdded(entry) ? [entry.file] : [])),
} as const;
