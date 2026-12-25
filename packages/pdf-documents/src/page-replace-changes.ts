// What a replace changes in the live changes (docs/specs/035-pdf-documents/organising-pages.md "Deleting, extracting
// and replacing"): the page's `content` set, and what was on its old content taken away in the same change: the edits
// to its text boxes, pictures and shapes, those added to it, the boxes grouped by hand and the deletions of its own
// objects. Its marks, threads, fields, links (those added here among them) and its other properties stand. Pure: the caller applies the changes as
// one step, so an undo brings everything back.
import * as Y from 'yjs';
import { PdfLiveChanges } from './live-changes';
import type { PageContent } from './page-content';
import type { PageName } from './page-name';
import { PdfChange, type PdfChangeRoot } from './pdf-change';

/** The roots whose entries are keyed `<page name>/<object name>`: the page's content as edited here. */
const BY_OBJECT: readonly PdfChangeRoot[] = ['objects', 'boxes'];

/** The changes that replace the page's content with `content`. */
export function pageReplaceChanges(doc: Y.Doc, page: PageName, content: PageContent): PdfChange[] {
  const prefix = `${page}/`;
  const changes: PdfChange[] = [
    PdfChange.replacePage(page, PdfLiveChanges.pageEntry(doc, page), content),
  ];
  for (const root of BY_OBJECT)
    for (const [key, entry] of doc.getMap<unknown>(root).entries())
      // A link added here lies on top of the page, not in its content: it stays.
      if (key.startsWith(prefix) && !(entry instanceof Y.Map && entry.get('kind') === 'link'))
        changes.push({ root, id: key, remove: true });
  for (const [id, kind] of PdfLiveChanges.removed(doc))
    if (kind === 'object' && id.startsWith(prefix)) changes.push(PdfChange.restoreFromFile(id));
  return changes;
}
