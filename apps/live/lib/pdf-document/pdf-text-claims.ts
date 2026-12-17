// Each page's claims (docs/specs/035-pdf-documents/editing-text.md "Split and Join"): the boxes of its edits, held and
// being typed, then its boxes grouped by hand, as the engine reads its boxes. A page with neither is not named. Pure.
import type * as Y from 'yjs';
import {
  PdfLiveChanges,
  TextBoxGrouping,
  type BoxLines,
  type PageClaims,
  type PageInfo,
  type TextBoxEdit,
} from '@livedoc/pdf-documents';

const push = (into: Map<number, BoxLines[]>, page: number, lines: BoxLines) => {
  const list = into.get(page);
  if (list) list.push(lines);
  else into.set(page, [lines]);
};

/** The claims of every page by index, from the live changes' groupings and `edits`, every box's edit as told. */
export function pageClaimsOf(
  doc: Y.Doc,
  pages: readonly Pick<PageInfo, 'name'>[],
  edits: ReadonlyMap<string, TextBoxEdit>,
): Map<number, PageClaims> {
  const index = new Map(pages.map(({ name }, at) => [name, at]));
  const edited = new Map<number, BoxLines[]>();
  const grouped = new Map<number, BoxLines[]>();
  for (const edit of edits.values()) if (!edit.added) push(edited, edit.page, edit.lines);
  for (const { page, lines } of PdfLiveChanges.textBoxGroups(doc)) {
    const at = index.get(page);
    if (at !== undefined) push(grouped, at, lines);
  }
  const claims = new Map<number, PageClaims>();
  for (const page of [...new Set([...edited.keys(), ...grouped.keys()])].sort((a, b) => a - b))
    claims.set(page, TextBoxGrouping.claims(edited.get(page) ?? [], grouped.get(page) ?? []));
  return claims;
}
