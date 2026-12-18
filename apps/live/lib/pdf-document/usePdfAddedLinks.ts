'use client';

// The links added in Editing (docs/specs/035-pdf-documents/objects.md "Links"), whoever added them, by the index of
// their page: read from the live changes as they land, each with where a press on it leads, so a page shows and
// follows them as its file's own in every mode. A page's list is the same value while its links stay as they were, so
// a page drawn again for another's change keeps its own.
import { useEffect, useState } from 'react';
import type * as Y from 'yjs';
import {
  AddedLink,
  PdfLiveChanges,
  type AddedLinkTo,
  type AddedName,
  type LinkTarget,
  type ObjectBounds,
  type PageInfo,
} from '@livedoc/pdf-documents';

/** A link added in Editing, as its page shows it. */
export type PdfAddedLink = {
  readonly name: AddedName;
  readonly rect: ObjectBounds;
  readonly to: AddedLinkTo;
  readonly target: LinkTarget;
};

export type PdfAddedLinks = ReadonlyMap<number, readonly PdfAddedLink[]>;

const NONE: PdfAddedLinks = new Map();

/** The added links by page index, the lists of `before` kept where a page's links are as they were. */
function read(
  doc: Y.Doc,
  pages: readonly Pick<PageInfo, 'name'>[],
  before: PdfAddedLinks,
): PdfAddedLinks {
  const indexOf = new Map(pages.map(({ name }, index) => [name, index]));
  const byPage = new Map<number, PdfAddedLink[]>();
  for (const { page, name, rect, to } of PdfLiveChanges.addedLinks(doc)) {
    const index = indexOf.get(page);
    if (index === undefined) continue;
    const link = { name, rect, to, target: AddedLink.target(to) };
    const list = byPage.get(index);
    if (list) list.push(link);
    else byPage.set(index, [link]);
  }
  let same = byPage.size === before.size;
  const kept = new Map<number, readonly PdfAddedLink[]>();
  for (const [index, links] of byPage) {
    const was = before.get(index);
    const unchanged = was !== undefined && JSON.stringify(was) === JSON.stringify(links);
    same &&= unchanged;
    kept.set(index, unchanged ? was : links);
  }
  return same ? before : kept;
}

export function usePdfAddedLinks(
  doc: Y.Doc | null,
  pages: readonly Pick<PageInfo, 'name'>[] | null,
): PdfAddedLinks {
  const [links, setLinks] = useState<{ doc: Y.Doc | null; links: PdfAddedLinks }>({
    doc: null,
    links: NONE,
  });
  useEffect(() => {
    if (!doc || !pages) return undefined;
    const root = doc.getMap('objects');
    const update = () =>
      setLinks((before) => {
        const was = before.doc === doc ? before.links : NONE;
        const now = read(doc, pages, was);
        return now === was && before.doc === doc ? before : { doc, links: now };
      });
    update();
    root.observeDeep(update);
    return () => root.unobserveDeep(update);
  }, [doc, pages]);
  return links.doc === doc ? links.links : NONE;
}
