'use client';

// The Link tool (docs/specs/035-pdf-documents/objects.md "Links": The Link tool): the toolbar's Link and Insert > Link
// take it in hand in Editing, checked while it is; Escape, taking it again or leaving Editing puts it down. A rectangle
// drawn with it, or a press on a link LiveDoc added, opens the link editor beside it: applying adds the link, changes
// where it goes or, with Link empty, removes it, each one step of undo. Only an Editor reaches Editing, and only a
// session that may change page content (`writable`) is offered it. Edit > Remove all links is offered with it.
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
  type AddedLinkTo,
  type ObjectBounds,
  type PageInfo,
  type PageLink,
  type PageName,
  type PdfEngine,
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
  pdfTargetHref,
  pdfLinkKind,
  pdfLinkOffers,
} from './pdf-link-editing';
import { PdfTextBoxTool } from './pdf-text-box-tool';
import { usePdfRemoveAllLinks } from './usePdfRemoveAllLinks';
import { PDF_LOCAL_ORIGIN, type PdfUndo } from './pdf-undo';
import type { PdfAddedLink } from './usePdfLinkEdits';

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
  readonly onEdit: (index: number, pressed: PdfLinkPressed, anchor: Box) => void;
  /** The selected link, which shows its handles; null for none. */
  readonly selected: PdfLinkSelected | null;
  /** A link moved or resized to `rect`, in page space. */
  readonly onPlace: (
    index: number,
    pressed: PdfLinkPressed,
    rect: ObjectBounds,
    change: PdfLinkPlaced,
  ) => void;
  /** A link deleted with Delete or Backspace. */
  readonly onRemove: (index: number, pressed: PdfLinkPressed) => void;
};

/** The selected link: its page's index, and its key (an added link's name, a file link's id). */
export type PdfLinkSelected = { readonly index: number; readonly key: string };

/** How a link was placed. */
export type PdfLinkPlaced = 'moved' | 'resized';

/** A pressed link's key: an added link's name, a file link's id. */
export const keyOf = (pressed: PdfLinkPressed): string =>
  pressed.kind === 'added' ? pressed.link.name : pressed.link.id;

/** A link pressed with the Link tool: one LiveDoc added, by its name, or one of the file's own, by its id. */
export type PdfLinkPressed =
  | { readonly kind: 'added'; readonly link: PdfAddedLink }
  | { readonly kind: 'file'; readonly link: PageLink & { readonly id: string } };

/** What the links are read from and written to: the open file's engine, live changes, pages and undo. */
export type PdfLinkLive = {
  readonly engine: Pick<PdfEngine, 'links'>;
  readonly binding: { readonly doc: Y.Doc };
  readonly pages: readonly Pick<PageInfo, 'name' | 'label'>[];
  readonly undo: Pick<PdfUndo, 'step'> | null;
};

/** The link editor open: on a rectangle drawn (`pressed` null) or on a link pressed, beside where it shows. */
type Editing = {
  readonly nonce: number;
  readonly index: number;
  readonly pressed: PdfLinkPressed | null;
  readonly rect: ObjectBounds;
  readonly anchor: Box;
  readonly href: string;
};

/** A pressed link removed: one added, its entry gone; one of the file's, deleted from the file. */
const removalOf = (page: PageName, pressed: PdfLinkPressed): PdfChange =>
  pressed.kind === 'added'
    ? PdfChange.removeAddedObject(page, pressed.link.name)
    : PdfChange.removeFromFile(pressed.link.id, 'link');

/**
 * A pressed link sent elsewhere: one added, its `to` set; one of the file's made one added in its place, its rectangle
 * kept (objects.md "Links": a link of the file).
 */
const retargetOf = (page: PageName, pressed: PdfLinkPressed, to: AddedLinkTo): PdfChange[] =>
  pressed.kind === 'added'
    ? [PdfChange.retargetLink(page, pressed.link.name, to)]
    : [
        PdfChange.removeFromFile(pressed.link.id, 'link'),
        PdfChange.addLink(page, AddedName.fresh(), AddedLink.of(pressed.link.rect, to)),
      ];

export function usePdfLinkTool(
  live: PdfLinkLive | null,
  {
    writable,
    editing: inEditing,
    documents,
    onProblem,
  }: {
    writable: boolean;
    editing: boolean;
    documents: readonly LinkDocument[];
    // Says what went wrong, or that nothing did.
    onProblem: (problem: string) => void;
  },
): { linking: PdfPageLinking | null; actions: OfficeActions; editor: ReactNode } {
  const [tool] = useState(PdfTextBoxTool.create);
  const inHand = useSyncExternalStore(tool.subscribe, tool.inHand, () => false);
  const [editing, setEditing] = useState<Editing | null>(null);
  // The link last pressed or placed: it shows its handles while the tool is in hand.
  const [selected, setSelected] = useState<PdfLinkSelected | null>(null);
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

  const write = useCallback(
    (index: number, changes: readonly PdfChange[]): boolean => {
      const page = live?.pages[index]?.name;
      if (!live || !page) return false;
      const apply = () => {
        const result = PdfChangeset.apply(live.binding.doc, changes, PDF_LOCAL_ORIGIN);
        return result.ok ? null : result.refusal;
      };
      const refusal = live.undo ? live.undo.step({ page }, apply) : apply();
      if (refusal) debugLog(`[pdf] object-edit-failed page=${index + 1} reason=${refusal}`);
      return refusal === null;
    },
    [live],
  );

  const close = useCallback(() => setEditing(null), []);

  // objects.md "Links": Moving and resizing. A link of the file placed becomes one LiveDoc added, selected by its name.
  const place = useCallback(
    (index: number, pressed: PdfLinkPressed, rect: ObjectBounds, change: PdfLinkPlaced) => {
      const page = live?.pages[index]?.name;
      if (!page) return;
      let changes: PdfChange[];
      let key: string;
      if (pressed.kind === 'added') {
        changes = [PdfChange.placeLink(page, pressed.link.name, rect)];
        key = pressed.link.name;
      } else {
        const to = AddedLink.toOfTarget(pressed.link.target);
        if (!to) return;
        const name = AddedName.fresh();
        changes = [
          PdfChange.removeFromFile(pressed.link.id, 'link'),
          PdfChange.addLink(page, name, AddedLink.of(rect, to)),
        ];
        key = name;
      }
      if (!write(index, changes)) return;
      setSelected({ index, key });
      track('Pdf', 'Changed', `Link.${change === 'moved' ? 'Moved' : 'Resized'}`);
      debugLog(`[pdf] link-placed page=${index + 1} change=${change}`);
    },
    [live, write],
  );

  const remove = useCallback(
    (index: number, pressed: PdfLinkPressed) => {
      const page = live?.pages[index]?.name;
      if (!page || !write(index, [removalOf(page, pressed)])) return;
      setSelected(null);
      track('Pdf', 'Deleted', 'Link');
      debugLog(`[pdf] link-removed page=${index + 1}`);
    },
    [live, write],
  );

  const linking = useMemo(
    (): PdfPageLinking | null =>
      offered
        ? {
            tool,
            selected: inHand ? selected : null,
            onDraw: (index, rect, anchor) =>
              setEditing({ nonce: Date.now(), index, pressed: null, rect, anchor, href: '' }),
            onEdit: (index, pressed, anchor) => {
              setSelected({ index, key: keyOf(pressed) });
              setEditing({
                nonce: Date.now(),
                index,
                pressed,
                rect: pressed.link.rect,
                anchor,
                href: pdfTargetHref(pressed.link.target, live.pages),
              });
            },
            onPlace: place,
            onRemove: remove,
          }
        : null,
    [offered, tool, live, inHand, selected, place, remove],
  );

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
      const { pressed } = open;
      if (applied.kind === 'none') {
        if (pressed && write(open.index, [removalOf(page, pressed)])) {
          track('Pdf', 'Deleted', 'Link');
          debugLog(`[pdf] link-removed page=${at}`);
        }
      } else {
        const kind = pdfLinkKind(applied.to, origin);
        if (pressed) {
          if (
            pdfLinkHref(applied.to, live.pages) !== open.href &&
            write(open.index, retargetOf(page, pressed, applied.to))
          ) {
            track('Pdf', 'Changed', `Link.${PDF_LINK_TYPES[kind]}`);
            debugLog(`[pdf] link-changed page=${at} to=${kind}`);
          }
        } else if (
          write(open.index, [
            PdfChange.addLink(page, AddedName.fresh(), AddedLink.of(open.rect, applied.to)),
          ])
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

  const removeAll = usePdfRemoveAllLinks(live, offered, onProblem);
  const actions = useMemo(
    (): OfficeActions =>
      offered
        ? {
            [INSERT_LINK]: { run: () => tool.set(!inHand), checked: inHand },
            ...removeAll.actions,
          }
        : {},
    [offered, inHand, tool, removeAll.actions],
  );

  const pages = live?.pages ?? null;
  const linkEditor =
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

  const editor = (
    <>
      {linkEditor}
      {removeAll.dialog}
    </>
  );
  return { linking, actions, editor };
}
