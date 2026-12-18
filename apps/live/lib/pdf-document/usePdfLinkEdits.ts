'use client';

// The links added in Editing (docs/specs/035-pdf-documents/objects.md "Links"), whoever added them, by the index of
// their page, and the file's own links deleted, by name: read from the live changes as they land, each with where a
// press on it leads, its look and its lock, so a page shows and follows them as its file's own in every mode.
// A page's list is the same value while its links stay as they were, so a page drawn again for another's change
// keeps its own.
import { useEffect, useMemo, useState } from 'react';
import type * as Y from 'yjs';
import {
  AddedLink,
  PdfLiveChanges,
  type NamedPlace,
  type AddedLinkTo,
  type AddedName,
  type LinkLook,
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
  /** Its look where visible (objects.md "Links": Look). */
  readonly look?: LinkLook;
  /** Set where locked (objects.md "Links": Locked). */
  readonly locked?: true;
};

export type PdfAddedLinks = ReadonlyMap<number, readonly PdfAddedLink[]>;

/**
 * The links as Editing changed them: those added, by page index, and the file's own deleted, by name; and the named
 * places as listed, which a link of the file naming one goes to, or nowhere once it is deleted.
 */
export type PdfLinkEdits = {
  readonly added: PdfAddedLinks;
  readonly removed: ReadonlySet<string>;
  readonly places: readonly NamedPlace[];
};

type HeldEdits = Omit<PdfLinkEdits, 'places'>;

const NONE: PdfAddedLinks = new Map();
const NO_EDITS: HeldEdits = { added: NONE, removed: new Set() };

/** The file's own links deleted, by name; `before` kept where they are the same. */
function removedLinks(doc: Y.Doc, before: ReadonlySet<string>): ReadonlySet<string> {
  const now = new Set(
    [...PdfLiveChanges.removed(doc)].flatMap(([id, kind]) => (kind === 'link' ? [id] : [])),
  );
  return now.size === before.size && [...now].every((id) => before.has(id)) ? before : now;
}

/** The added links by page index, the lists of `before` kept where a page's links are as they were. */
function read(
  doc: Y.Doc,
  pages: readonly Pick<PageInfo, 'name'>[],
  places: readonly NamedPlace[],
  before: PdfAddedLinks,
): PdfAddedLinks {
  const indexOf = new Map(pages.map(({ name }, index) => [name, index]));
  const byPage = new Map<number, PdfAddedLink[]>();
  for (const { page, name, ...read } of PdfLiveChanges.addedLinks(doc)) {
    const index = indexOf.get(page);
    if (index === undefined) continue;
    const link: PdfAddedLink = { name, ...read, target: AddedLink.target(read.to, places) };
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

export function usePdfLinkEdits(
  doc: Y.Doc | null,
  pages: readonly Pick<PageInfo, 'name'>[] | null,
  // The named places as listed: a link to one goes where it is, or nowhere once it is deleted.
  places: readonly NamedPlace[],
): PdfLinkEdits {
  const [links, setLinks] = useState<{ doc: Y.Doc | null; edits: HeldEdits }>({
    doc: null,
    edits: NO_EDITS,
  });
  useEffect(() => {
    if (!doc || !pages) return undefined;
    const roots = [doc.getMap('objects'), doc.getMap('removed')];
    const update = () =>
      setLinks((before) => {
        const was = before.doc === doc ? before.edits : NO_EDITS;
        const added = read(doc, pages, places, was.added);
        const removed = removedLinks(doc, was.removed);
        return added === was.added && removed === was.removed && before.doc === doc
          ? before
          : { doc, edits: { added, removed } };
      });
    update();
    for (const root of roots) root.observeDeep(update);
    return () => {
      for (const root of roots) root.unobserveDeep(update);
    };
  }, [doc, pages, places]);
  const held = links.doc === doc ? links.edits : NO_EDITS;
  return useMemo(() => ({ ...held, places }), [held, places]);
}
