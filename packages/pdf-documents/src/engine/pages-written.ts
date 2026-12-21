// The pages a file is shown and baked with (docs/specs/035-pdf-documents/organising-pages.md "In the file"): the
// stored file with the inserted pages written in at its end, then the replaced pages' content written over theirs.
// Run on the file the engine shows and on the file a bake writes alike, so both name and draw everything the same.
// The file shown takes the fields built too, written last as the bake writes them (building-fields.md "In the file").
import type { PdfEngineLog, PagesToWrite } from '../engine-contract';
import { writeBuiltFields, type BuiltFieldsWritten } from './built-fields-file';
import { writeFileFieldChanges } from './file-fields-file';
import { filePageGroups } from './insert-file-pages';
import { insertPages, pageNamesOf, type PagesInserted } from './insert-pages';
import { replacePages, type PagesReplaced } from './replace-pages';
import { openWriter } from './writer';
import type { PageName } from '../page-name';

/** What was written: the inserted pages, named by their object numbers, the replaced pages and the fields built. */
export type PagesWritten = {
  readonly bytes: Uint8Array<ArrayBuffer>;
  readonly inserted: PagesInserted;
  readonly replaced: PagesReplaced;
  /** The fields built written; null where none was asked. */
  readonly builtFields: BuiltFieldsWritten | null;
};

const NONE_INSERTED: PagesInserted = {
  names: new Map(),
  count: 0,
  copies: 0,
  blank: 0,
  fields: 0,
  marks: 0,
  lost: 0,
  files: { pages: 0, files: 0, renamed: 0, marks: 0, lost: 0, bookmarks: 0 },
};

const NONE_REPLACED: PagesReplaced = { count: 0, files: 0, pictures: 0, lost: 0 };

/**
 * The stored file with what `pick` names from its own pages written in; the stored file itself where nothing is, null
 * where the writer cannot read it. `files`: the PDFs and pictures the pages take, by blob key. The stored bytes are
 * never touched.
 */
export async function withPagesWritten(
  stored: Uint8Array<ArrayBuffer>,
  password: string | null,
  pick: (own: readonly PageName[]) => PagesToWrite,
  log: PdfEngineLog = () => {},
  files: ReadonlyMap<string, Uint8Array> = new Map(),
): Promise<PagesWritten | null> {
  const pdf = await openWriter(stored, password);
  if (!pdf) return null;
  const own = pageNamesOf(pdf, new Map());
  const {
    inserted = [],
    replaced = new Map(),
    builtFields = new Map(),
    fileFields = new Map(),
    fileFieldsRemoved = new Set(),
  } = pick(own);
  if (
    inserted.length === 0 &&
    replaced.size === 0 &&
    builtFields.size === 0 &&
    fileFields.size === 0 &&
    fileFieldsRemoved.size === 0
  )
    return { bytes: stored, inserted: NONE_INSERTED, replaced: NONE_REPLACED, builtFields: null };
  // building-fields.md "A field of the file": onto the stored file's own objects, before any page is added.
  const changed = writeFileFieldChanges(pdf, fileFields, fileFieldsRemoved);
  if (changed)
    log(
      `[pdf] file-fields-shown count=${changed.count} removed=${changed.removed} lost=${changed.lost} drawn=${changed.drawn}`,
    );
  let written = NONE_INSERTED;
  if (inserted.length > 0) {
    const groups = await filePageGroups(inserted, files);
    written = insertPages(pdf, own, inserted, groups);
    if (groups.length > 0)
      log(
        `[pdf] pages-inserted-files files=${written.files.files} pages=${written.files.pages} renamed=${written.files.renamed} bookmarks=${written.files.bookmarks}`,
      );
    const { count, copies, blank, fields, marks, lost } = written;
    log(
      `[pdf] pages-inserted count=${count} copies=${copies} blank=${blank} fields=${fields} marks=${marks} lost=${lost}`,
    );
  }
  let swapped = NONE_REPLACED;
  if (replaced.size > 0) {
    const names = pageNamesOf(pdf, written.names);
    const refs = new Map(pdf.getPages().map((page, at) => [names[at]!, page.ref] as const));
    swapped = await replacePages(pdf, refs, replaced, files);
    log(
      `[pdf] pages-replaced count=${swapped.count} files=${swapped.files} pictures=${swapped.pictures} lost=${swapped.lost}`,
    );
  }
  let built: BuiltFieldsWritten | null = null;
  if (builtFields.size > 0) {
    const names = pageNamesOf(pdf, written.names);
    const pages = new Map(pdf.getPages().map((page, at) => [names[at]!, page] as const));
    built = writeBuiltFields(pdf, pages, builtFields);
    log(`[pdf] built-fields-shown count=${built?.count ?? 0} lost=${built?.lost ?? 0}`);
  }
  // Appended where the file takes an addition: the stored file's bytes stand as they are, before the pages.
  const incremental = pdf.canSaveIncrementally() === null;
  const bytes = (await pdf.save({ incremental })) as Uint8Array<ArrayBuffer>;
  return { bytes, inserted: written, replaced: swapped, builtFields: built };
}
