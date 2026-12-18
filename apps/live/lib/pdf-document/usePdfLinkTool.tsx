'use client';

// The Link tool (docs/specs/035-pdf-documents/objects.md "Links": The Link tool): the toolbar's Link and Insert > Link
// take it in hand in Editing, checked while it is; Escape, taking it again or leaving Editing puts it down. A rectangle
// drawn with it, or a press on a link LiveDoc added, opens the link editor beside it: applying adds the link, changes
// where it goes or, with Link empty, removes it, each one step of undo. A locked link is selected alone: never moved,
// retargeted, restyled or deleted until unlocked (Locked). Only an Editor reaches Editing, and only a session that may
// change page content (`writable`) is offered it. Edit > Remove all links and Link properties are offered with it.
// Taken up with text selected, it opens the editor on the selection at once, and applying links each line (Linking
// text).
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
  type NamedPlace,
  type ObjectBounds,
  type PageInfo,
  type PageLink,
  type PdfEngine,
} from '@livedoc/pdf-documents';
import { lucideFileText, lucideFile, lucideFlag } from '@livedoc/icons/lucide';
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
import { usePdfAddressLinks } from './usePdfAddressLinks';
import { PDF_LOCAL_ORIGIN, type PdfUndo } from './pdf-undo';
import type { PdfLinkEdits } from './usePdfLinkEdits';
import {
  keyOf,
  lockedOf,
  PdfLinkChanges,
  type PdfLinkChanged,
  type PdfLinkPressed,
} from './pdf-link-changes';
import { usePdfLinkProperties, type PdfLinkProperties } from './usePdfLinkProperties';
import { pdfTextLinkLines, type PdfTextToLink } from './pdf-text-link';

const GLYPHS = {
  pages: lucideGlyph(lucideFile, 16),
  places: lucideGlyph(lucideFlag, 16),
  documents: lucideGlyph(lucideFileText, 16),
};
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

/** The selected link as it stands now: its page's index, and the link. */
export type PdfLinkChosen = { readonly index: number; readonly pressed: PdfLinkPressed };

/** The selected link as held: a file link's as it was read, for it changes only by becoming one added. */
type Held = PdfLinkSelected & { readonly file: (PageLink & { readonly id: string }) | null };

/** What the links are read from and written to: the open file's engine, live changes, pages and undo. */
export type PdfLinkLive = {
  readonly engine: Pick<PdfEngine, 'links' | 'pageMatrix' | 'pageText'>;
  readonly binding: { readonly doc: Y.Doc };
  readonly pages: readonly Pick<PageInfo, 'name' | 'label' | 'width' | 'height'>[];
  readonly undo: Pick<PdfUndo, 'step'> | null;
};

/** The text selected to link, letting it go, and where it is drawn in the window (null where it is not). */
export type PdfLinkText = {
  readonly selected: PdfTextToLink | null;
  readonly clear: () => void;
  readonly anchor: () => Box | null;
};

/**
 * The link editor open: on a rectangle drawn (`pressed` null), on a selection's lines (`lines`, `rect` the first's)
 * or on a link pressed, beside where it shows.
 */
type Editing = {
  readonly nonce: number;
  readonly index: number;
  readonly pressed: PdfLinkPressed | null;
  readonly rect: ObjectBounds;
  readonly anchor: Box;
  readonly href: string;
  readonly lines?: readonly ObjectBounds[];
};

/** A change refused for a locked link (objects.md "Links": Locked). */
const refusedLocked = (index: number, change: string) =>
  debugLog(`[pdf] link-locked-refused page=${index + 1} change=${change}`);

/** The selected link as it stands now: an added one read afresh, a file's while it is not deleted; else none. */
function chosenOf(held: Held | null, edits: PdfLinkEdits): PdfLinkChosen | null {
  if (!held) return null;
  const own = edits.added.get(held.index)?.find((link) => link.name === held.key);
  if (own) return { index: held.index, pressed: { kind: 'added', link: own } };
  return held.file && !edits.removed.has(held.file.id)
    ? { index: held.index, pressed: { kind: 'file', link: held.file } }
    : null;
}

export function usePdfLinkTool(
  live: PdfLinkLive | null,
  {
    writable,
    editing: inEditing,
    documents,
    places,
    edits,
    text,
    onProblem,
  }: {
    writable: boolean;
    editing: boolean;
    documents: readonly LinkDocument[];
    // The named places as listed: Link offers them, and a link to one names it.
    places: readonly NamedPlace[];
    // The links as Editing changed them, which the selected link is read from.
    edits: PdfLinkEdits;
    // The text selected, which taking the tool up links (objects.md "Links": Linking text).
    text: PdfLinkText;
    // Says what went wrong, or that nothing did.
    onProblem: (problem: string) => void;
  },
): {
  linking: PdfPageLinking | null;
  actions: OfficeActions;
  editor: ReactNode;
  properties: PdfLinkProperties;
} {
  const [tool] = useState(PdfTextBoxTool.create);
  const inHand = useSyncExternalStore(tool.subscribe, tool.inHand, () => false);
  const [editing, setEditing] = useState<Editing | null>(null);
  // The link last pressed or placed: it shows its handles while the tool is in hand.
  const [selected, setSelected] = useState<Held | null>(null);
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

  /** A link changed, one step of undo; selected after under the key it is known by now. */
  const change = useCallback(
    (index: number, changed: PdfLinkChanged | null): boolean => {
      if (!changed || !write(index, changed.changes)) return false;
      setSelected((was) =>
        was && was.index === index && was.key !== changed.key
          ? { index, key: changed.key, file: null }
          : was,
      );
      return true;
    },
    [write],
  );
  const select = useCallback((index: number, pressed: PdfLinkPressed) => {
    setSelected({
      index,
      key: keyOf(pressed),
      file: pressed.kind === 'file' ? pressed.link : null,
    });
  }, []);

  // objects.md "Links": Moving and resizing. A link of the file placed becomes one LiveDoc added, selected by its name.
  const place = useCallback(
    (index: number, pressed: PdfLinkPressed, rect: ObjectBounds, placed: PdfLinkPlaced) => {
      const page = live?.pages[index]?.name;
      if (!page) return;
      if (lockedOf(pressed)) return refusedLocked(index, placed);
      select(index, pressed);
      if (!change(index, PdfLinkChanges.place(page, pressed, rect))) return;
      track('Pdf', 'Changed', `Link.${placed === 'moved' ? 'Moved' : 'Resized'}`);
      debugLog(`[pdf] link-placed page=${index + 1} change=${placed}`);
    },
    [live, select, change],
  );

  const remove = useCallback(
    (index: number, pressed: PdfLinkPressed) => {
      const page = live?.pages[index]?.name;
      if (!page) return;
      if (lockedOf(pressed)) return refusedLocked(index, 'deleted');
      if (!write(index, [PdfLinkChanges.removal(page, pressed)])) return;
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
            selected: inHand && selected ? { index: selected.index, key: selected.key } : null,
            onDraw: (index, rect, anchor) =>
              setEditing({ nonce: Date.now(), index, pressed: null, rect, anchor, href: '' }),
            onEdit: (index, pressed, anchor) => {
              select(index, pressed);
              // A locked link is selected alone (objects.md "Links": Locked).
              if (lockedOf(pressed)) {
                setEditing(null);
                return refusedLocked(index, 'retargeted');
              }
              setEditing({
                nonce: Date.now(),
                index,
                pressed,
                rect: pressed.link.rect,
                anchor,
                href: pdfTargetHref(pressed.link.target, live.pages, places),
              });
            },
            onPlace: place,
            onRemove: remove,
          }
        : null,
    [offered, tool, live, places, inHand, selected, select, place, remove],
  );

  const apply = useCallback(
    (_text: string | null, typed: string): string | null => {
      if (!open || !live) return null;
      const page = live.pages[open.index]?.name;
      if (!page) return null;
      const applied = pdfLinkApplied(typed, live.pages, places);
      const at = open.index + 1;
      if (applied.kind === 'refused') {
        debugLog(`[pdf] link-address-refused reason=${applied.reason}`);
        return applied.problem;
      }
      const origin = window.location.origin;
      const { pressed } = open;
      if (applied.kind === 'none') {
        if (pressed && write(open.index, [PdfLinkChanges.removal(page, pressed)])) {
          track('Pdf', 'Deleted', 'Link');
          debugLog(`[pdf] link-removed page=${at}`);
        }
      } else {
        const kind = pdfLinkKind(applied.to, origin);
        if (pressed) {
          if (
            pdfLinkHref(applied.to, live.pages, places) !== open.href &&
            change(open.index, PdfLinkChanges.retarget(page, pressed, applied.to))
          ) {
            track('Pdf', 'Changed', `Link.${PDF_LINK_TYPES[kind]}`);
            debugLog(`[pdf] link-changed page=${at} to=${kind}`);
          }
        } else {
          // A rectangle drawn makes one link; a selection's lines one a line (objects.md "Links": Linking text).
          const made = (open.lines ?? [open.rect]).map((rect) => ({
            name: AddedName.fresh(),
            rect,
          }));
          const adds = made.map(({ name, rect }) =>
            PdfChange.addLink(page, name, AddedLink.of(rect, applied.to)),
          );
          if (write(open.index, adds)) {
            track('Pdf', 'Added', `Link.${PDF_LINK_TYPES[kind]}`);
            if (open.lines) {
              debugLog(`[pdf] text-linked page=${at} lines=${made.length} to=${kind}`);
              text.clear();
              setSelected({ index: open.index, key: made[0]!.name, file: null });
            } else debugLog(`[pdf] link-added page=${at} to=${kind}`);
          }
        }
      }
      setEditing(null);
      return null;
    },
    [open, live, places, write, change, text],
  );

  // Taken up with text selected, the tool opens the editor on the selection's lines once they are read.
  const { selected: textSelected, anchor: textAnchor } = text;
  const takeUp = useCallback(() => {
    tool.set(true);
    const anchor = textSelected && live ? textAnchor() : null;
    if (!anchor || !textSelected || !live) return;
    const { page: index, quads } = textSelected;
    void pdfTextLinkLines(live.engine, live.pages[index], index, quads).then((lines) => {
      // The tool put down meanwhile, or no line on the page: the tool alone.
      if (lines.length === 0 || !tool.inHand()) return;
      setEditing({
        nonce: Date.now(),
        index,
        pressed: null,
        rect: lines[0]!,
        anchor,
        href: '',
        lines,
      });
    });
  }, [tool, live, textSelected, textAnchor]);

  const removeAll = usePdfRemoveAllLinks(live, offered, onProblem);
  const addressLinks = usePdfAddressLinks(live, offered, edits, onProblem);
  const chosen = useMemo(
    () => (offered && inHand ? chosenOf(selected, edits) : null),
    [offered, inHand, selected, edits],
  );
  const properties = usePdfLinkProperties({
    offered: offered && inHand,
    chosen,
    pages: live?.pages ?? null,
    places,
    change,
  });
  const actions = useMemo(
    (): OfficeActions =>
      offered
        ? {
            [INSERT_LINK]: { run: () => (inHand ? tool.set(false) : takeUp()), checked: inHand },
            ...removeAll.actions,
            ...addressLinks.actions,
            ...properties.actions,
          }
        : {},
    [offered, inHand, tool, takeUp, removeAll.actions, addressLinks.actions, properties.actions],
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
        offers={(typed) => pdfLinkOffers(typed, pages, documents, window.location.origin, places)}
        onApply={apply}
        onClose={close}
      />
    ) : null;

  const editor = (
    <>
      {linkEditor}
      {removeAll.dialog}
      {addressLinks.dialog}
    </>
  );
  return { linking, actions, editor, properties };
}
