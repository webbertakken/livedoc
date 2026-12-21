// What a duplicate copies of the live changes on the page it copies (docs/specs/035-pdf-documents/organising-pages.md
// "Moving and duplicating": What a copy holds): its marks, each a mark of its own; the deletions of the file's marks
// and links on it; the edits to its text boxes, pictures and shapes and the boxes grouped by hand, under the copy's
// name; and the words recognised on it (scans.md). Never its threads, field values or named places. Pure: the changes are made by the caller, in one changeset.
import type * as Y from 'yjs';
import { PdfLiveChanges } from './live-changes';
import { Mark } from './mark';
import { PageCopy } from './page-copy';
import type { PageName } from './page-name';
import { PdfChange, type PdfChangeRoot } from './pdf-change';

/** The roots whose entries are keyed `<page name>/<object name>`, copied under the copy's page name. */
const BY_OBJECT: readonly PdfChangeRoot[] = ['objects', 'boxes'];

export type PageCopyInputs = {
  readonly doc: Y.Doc;
  /** The page copied, and the copy's name. */
  readonly source: PageName;
  readonly target: PageName;
  /** The names of the file's own marks and links on the page copied, as the reader reads the file shown. */
  readonly fileNames: readonly string[];
  /** A fresh id for a mark made here, copied. */
  readonly freshId: () => string;
};

/** The changes that copy the page's own live changes onto its copy. */
export function pageCopyChanges({
  doc,
  source,
  target,
  fileNames,
  freshId,
}: PageCopyInputs): PdfChange[] {
  const ofFile = new Set(fileNames);
  const marks = PdfLiveChanges.marks(doc).filter((mark) => mark.page === source);
  // A mark of the file changed here keeps the name its copy in the file has; a mark made here takes a fresh one.
  const ids = new Map(
    marks.map(({ id }) => [id, ofFile.has(id) ? PageCopy.markName(target, id) : freshId()]),
  );
  const renamed = (id: string) => ids.get(id) ?? PageCopy.markName(target, id);
  const changes: PdfChange[] = marks.flatMap((mark) => {
    const copy = Mark.parse({
      ...mark,
      id: renamed(mark.id),
      page: target,
      ...(mark.group ? { group: renamed(mark.group) } : {}),
    });
    return copy ? [PdfChange.addMark(copy)] : [];
  });
  for (const [id, kind] of PdfLiveChanges.removed(doc)) {
    if ((kind === 'mark' || kind === 'link') && ofFile.has(id))
      changes.push(PdfChange.removeFromFile(PageCopy.markName(target, id), kind));
    else if (kind === 'object' && id.startsWith(`${source}/`))
      changes.push(PdfChange.removeFromFile(`${target}${id.slice(source.length)}`, kind));
  }
  for (const root of BY_OBJECT)
    for (const [key, entry] of doc.getMap<Y.Map<unknown>>(root).entries())
      if (key.startsWith(`${source}/`) && typeof entry.toJSON === 'function')
        changes.push({ root, id: `${target}${key.slice(source.length)}`, put: entry.toJSON() });
  const recognised = doc.getMap<Y.Map<unknown>>('recognised').get(source);
  if (recognised && typeof recognised.toJSON === 'function')
    changes.push({ root: 'recognised', id: target, put: recognised.toJSON() });
  return changes;
}
