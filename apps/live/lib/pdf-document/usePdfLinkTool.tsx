'use client';

// The Link tool (docs/specs/035-pdf-documents/objects.md "Links": The Link tool): the toolbar's Link and Insert > Link
// take it in hand in Editing, checked while it is; Escape, taking it again or leaving Editing puts it down. A rectangle
// drawn with it, or a press on a link LiveDoc added, opens the link editor beside it: applying adds the link, changes
// where it goes or, with Link empty, removes it, each one step of undo. Only an Editor reaches Editing, and only a
// session that may change page content (`writable`) is offered it.
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import type * as Y from 'yjs';
import {
  AddedLink,
  AddedName,
  PdfChange,
  PdfChangeset,
  type ObjectBounds,
  type PageInfo,
} from '@livedoc/pdf-documents';
import { lucideFileText, lucideFile } from '@livedoc/icons/lucide';
import { lucideGlyph } from '@livedoc/ui';
import { OfficeLinkEditor, type OfficeLinkGroup } from '@/components/office/OfficeLinkEditor';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import type { Box } from '@/lib/office/popup-place';
import { track } from '@/lib/telemetry';
import type { LinkDocument } from '@/lib/text-document/text-document-links';
import { INSERT_LINK } from './pdf-menus';
import {
  PDF_LINK_GROUPS,
  PDF_LINK_TYPES,
  pdfLinkApplied,
  pdfLinkHref,
  pdfLinkKind,
  pdfLinkOffers,
} from './pdf-link-editing';
import { PdfTextBoxTool } from './pdf-text-box-tool';
import { PDF_LOCAL_ORIGIN, type PdfUndo } from './pdf-undo';
import type { PdfAddedLink } from './usePdfAddedLinks';

const GLYPHS = { pages: lucideGlyph(lucideFile, 16), documents: lucideGlyph(lucideFileText, 16) };
const GROUPS: readonly OfficeLinkGroup[] = PDF_LINK_GROUPS.map(([id, heading]) => ({
  id,
  heading,
  glyph: GLYPHS[id],
}));

/** What the Link tool's layer over a page needs: the tool, and where a rectangle drawn and a press on a link go. */
export type PdfPageLinking = {
  readonly tool: PdfTextBoxTool;
  readonly onDraw: (index: number, rect: ObjectBounds, anchor: Box) => void;
  readonly onEdit: (index: number, link: PdfAddedLink, anchor: Box) => void;
};

/** What the links are written to: the open file's live changes, its pages and undo. */
export type PdfLinkLive = {
  readonly binding: { readonly doc: Y.Doc };
  readonly pages: readonly Pick<PageInfo, 'name' | 'label'>[];
  readonly undo: Pick<PdfUndo, 'step'> | null;
};

/** The link editor open: on a rectangle drawn (`name` null) or on a link added, beside where it shows. */
type Editing = {
  readonly nonce: number;
  readonly index: number;
  readonly name: AddedName | null;
  readonly rect: ObjectBounds;
  readonly anchor: Box;
  readonly href: string;
};

export function usePdfLinkTool(
  live: PdfLinkLive | null,
  {
    writable,
    editing: inEditing,
    documents,
  }: { writable: boolean; editing: boolean; documents: readonly LinkDocument[] },
): { linking: PdfPageLinking | null; actions: OfficeActions; editor: ReactNode } {
  const [tool] = useState(PdfTextBoxTool.create);
  const inHand = useSyncExternalStore(tool.subscribe, tool.inHand, () => false);
  const [editing, setEditing] = useState<Editing | null>(null);
  const offered = writable && inEditing && live !== null;

  // Leaving Editing, or losing the right to change the page, puts the tool down; the editor shows only while offered.
  useEffect(() => {
    if (!offered) tool.set(false);
  }, [offered, tool]);
  const open = offered ? editing : null;

  // Escape puts the tool down; the editor's own Escape closes the editor alone.
  useEffect(() => {
    if (!inHand) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      tool.set(false);
      setEditing(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [inHand, tool]);

  const linking = useMemo(
    (): PdfPageLinking | null =>
      offered
        ? {
            tool,
            onDraw: (index, rect, anchor) =>
              setEditing({ nonce: Date.now(), index, name: null, rect, anchor, href: '' }),
            onEdit: (index, link, anchor) =>
              setEditing({
                nonce: Date.now(),
                index,
                name: link.name,
                rect: link.rect,
                anchor,
                href: pdfLinkHref(link.to, live.pages),
              }),
          }
        : null,
    [offered, tool, live],
  );

  const write = useCallback(
    (index: number, change: PdfChange): boolean => {
      const page = live?.pages[index]?.name;
      if (!live || !page) return false;
      const apply = () => {
        const result = PdfChangeset.apply(live.binding.doc, [change], PDF_LOCAL_ORIGIN);
        return result.ok ? null : result.refusal;
      };
      const refusal = live.undo ? live.undo.step({ page }, apply) : apply();
      if (refusal) debugLog(`[pdf] object-edit-failed page=${index + 1} reason=${refusal}`);
      return refusal === null;
    },
    [live],
  );

  const close = useCallback(() => setEditing(null), []);

  const apply = useCallback(
    (_text: string | null, typed: string): string | null => {
      if (!open || !live) return null;
      const page = live.pages[open.index]?.name;
      if (!page) return null;
      const applied = pdfLinkApplied(typed, live.pages);
      const at = open.index + 1;
      if (applied.kind === 'refused') {
        debugLog(`[pdf] link-address-refused reason=${applied.reason}`);
        return applied.problem;
      }
      const origin = window.location.origin;
      if (applied.kind === 'none') {
        if (open.name && write(open.index, PdfChange.removeAddedObject(page, open.name))) {
          track('Pdf', 'Deleted', 'Link');
          debugLog(`[pdf] link-removed page=${at}`);
        }
      } else {
        const kind = pdfLinkKind(applied.to, origin);
        if (open.name) {
          if (
            pdfLinkHref(applied.to, live.pages) !== open.href &&
            write(open.index, PdfChange.retargetLink(page, open.name, applied.to))
          ) {
            track('Pdf', 'Changed', `Link.${PDF_LINK_TYPES[kind]}`);
            debugLog(`[pdf] link-changed page=${at} to=${kind}`);
          }
        } else if (
          write(
            open.index,
            PdfChange.addLink(page, AddedName.fresh(), AddedLink.of(open.rect, applied.to)),
          )
        ) {
          track('Pdf', 'Added', `Link.${PDF_LINK_TYPES[kind]}`);
          debugLog(`[pdf] link-added page=${at} to=${kind}`);
        }
      }
      setEditing(null);
      return null;
    },
    [open, live, write],
  );

  const actions = useMemo(
    (): OfficeActions =>
      offered ? { [INSERT_LINK]: { run: () => tool.set(!inHand), checked: inHand } } : {},
    [offered, inHand, tool],
  );

  const pages = live?.pages ?? null;
  const editor =
    open && pages ? (
      <OfficeLinkEditor
        key={open.nonce}
        anchor={open.anchor}
        text={null}
        href={open.href}
        groups={GROUPS}
        offers={(typed) => pdfLinkOffers(typed, pages, documents, window.location.origin)}
        onApply={apply}
        onClose={close}
      />
    ) : null;

  return { linking, actions, editor };
}
