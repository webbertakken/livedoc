'use client';

// A PDF document's pictures and shapes as the surface holds them (docs/specs/035-pdf-documents/objects.md): their
// edits, drawn in every mode; the Object tool and Format's actions on what it selects, in Editing; the pictures added
// and changed, and the picture under the pointer saved from the context menu; the shape selected restyled; what is
// selected ordered, aligned, distributed and matched in size; each page's drawing count, its text's and its objects'
// together, for its thumbnail; the selected copied, cut, pasted and duplicated; and the links added, with the Link
// tool that adds and changes them.
import { useCallback, useMemo, type KeyboardEvent, type ReactNode } from 'react';
import {
  ADDED_SHAPE_KINDS,
  AddedShape,
  type AddedShapeKind,
  type NamedPlace,
  type PageInfo,
  type PdfEngine,
} from '@livedoc/pdf-documents';
import type { ToolShape } from './pdf-shape';
import type { ToolLook } from './pdf-tool-look';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { usePdfObjectActions } from './usePdfObjectActions';
import { SAVE_PICTURE_UNDER } from './pdf-context-menu';
import { usePdfObjectAlign } from './usePdfObjectAlign';
import { usePdfPictureUnder } from './usePdfPictureUnder';
import { usePdfObjectOrder } from './usePdfObjectOrder';
import { usePdfObjectPage } from './usePdfObjectPage';
import { usePdfObjectClipboard, type PdfObjectClipboard } from './usePdfObjectClipboard';
import { usePdfObjectEdits, type PdfObjectEdits, type PdfObjectLive } from './usePdfObjectEdits';
import { usePdfPictures, type PdfPictures } from './usePdfPictures';
import { usePdfShapeRestyle } from './usePdfShapeRestyle';
import type { OfficeColours } from '@/components/office/OfficeColourControl';
import type { PdfTextEdits } from './usePdfTextEdits';
import type { LinkDocument } from '@/lib/text-document/text-document-links';
import { usePdfLinkEdits, type PdfLinkEdits } from './usePdfLinkEdits';
import { usePdfLinkText } from './usePdfLinkText';
import { usePdfLinkTool, type PdfLinkText, type PdfPageLinking } from './usePdfLinkTool';
import type { PdfLinkProperties } from './usePdfLinkProperties';

/** The open file's objects, with what its pictures are drawn and kept from. */
export type PdfObjectsLive = PdfObjectLive & {
  readonly engine: PdfObjectLive['engine'] &
    Pick<
      PdfEngine,
      'pageMatrix' | 'objectPicture' | 'objectShape' | 'pageObjects' | 'links' | 'pageText'
    >;
  readonly pages: readonly PageInfo[];
};

/** What adding and saving a picture needs besides the file (usePdfPictures.ts). */
export type PdfObjectsPictures = Omit<
  Parameters<typeof usePdfPictures>[0],
  'edits' | 'engine' | 'pages' | 'editing'
> & {
  /** Whether this person may copy the document out: a Viewer with downloading off may not save a picture. */
  readonly copyOut: boolean;
};

export function usePdfObjects(
  live: PdfObjectsLive | null,
  text: PdfTextEdits,
  {
    writable,
    editing,
    documents,
    places,
    selection,
    tab,
    mayCopy,
  }: {
    writable: boolean;
    editing: boolean;
    // The PDF tab open: where a copy comes from and goes (objects.md "Arranging": Copy, Paste).
    tab: string;
    // Whether the file allows its content to be copied.
    mayCopy: boolean;
    documents: readonly LinkDocument[];
    // The named places as listed (objects.md "Named places"): a link to one goes where it is.
    places: readonly NamedPlace[];
    // The text selected, which taking the Link tool up links (objects.md "Links": Linking text).
    selection: Omit<PdfLinkText, 'anchor'>;
  },
  pictures: PdfObjectsPictures,
): {
  edits: PdfObjectEdits;
  actions: OfficeActions;
  pictures: PdfPictures;
  drawings: ReadonlyMap<number, number>;
  /** The shape selected's colours, over every other's; null while no path is selected. */
  colours: OfficeColours | null;
  /** A line or shape a Shape tool drew made page content in Editing: whether it was taken (objects.md "Shapes"). */
  toContent: (index: number, shape: ToolShape, look: ToolLook) => boolean;
  /** A copy's pictures and shapes put on the page in view; null outside Editing (usePdfPaste.ts). */
  land: PdfObjectClipboard['land'];
  /** ⌘C and ⌘X on the surface with objects selected: whether the key was theirs. */
  onKey: (event: KeyboardEvent<HTMLElement>) => boolean;
  /** The links added, by page index, and the file's deleted, shown and followed so in every mode (objects.md "Links"). */
  linkEdits: PdfLinkEdits;
  /** The Link tool's layer over the pages; null where it is not offered. */
  linking: PdfPageLinking | null;
  /** The selected link's look and lock, for the side panel Link (objects.md "Links": Link properties). */
  linkProperties: PdfLinkProperties;
  /** The link editor while it is open. */
  linkEditor: ReactNode;
} {
  const edits = usePdfObjectEdits(live, writable, pictures.readPicture);
  const objectActions = usePdfObjectActions(edits, text, editing);
  const { copyOut, ...picturing } = pictures;
  const adding = usePdfPictures({
    ...picturing,
    edits,
    engine: live?.engine ?? null,
    pages: live?.pages ?? null,
    editing: writable && editing,
  });
  const restyle = usePdfShapeRestyle(edits, writable && editing);
  const selectedPage = usePdfObjectPage(
    edits,
    live?.engine ?? null,
    live?.pages ?? null,
    writable && editing,
  );
  const arrange = usePdfObjectOrder(edits, selectedPage);
  const align = usePdfObjectAlign(edits, selectedPage);
  const clipboard = usePdfObjectClipboard({
    live: live ?? null,
    edits,
    read: selectedPage,
    ...{ tab, page: pictures.page, editing: writable && editing, mayCopy },
    send: pictures.send,
    readPicture: pictures.readPicture,
    onProblem: pictures.onProblem,
  });
  const linkText = usePdfLinkText(text, selection, pictures.pagesElement);
  const linkEdits = usePdfLinkEdits(live?.binding.doc ?? null, live?.pages ?? null, places);
  const links = usePdfLinkTool(live, {
    ...{ writable, editing, documents, places },
    edits: linkEdits,
    text: linkText,
    onProblem: pictures.onProblem,
  });
  const under = usePdfPictureUnder({
    pagesElement: pictures.pagesElement,
    engine: live?.engine ?? null,
    pages: live?.pages ?? null,
    edits,
  });
  const { save } = adding;
  const saveUnder = useMemo(
    (): OfficeActions =>
      under && copyOut ? { [SAVE_PICTURE_UNDER]: { run: () => void save(under) } } : {},
    [under, copyOut, save],
  );
  const actions = useMemo(
    () => ({
      ...saveUnder,
      ...objectActions,
      ...adding.actions,
      ...restyle?.actions,
      ...arrange,
      ...align,
      ...links.actions,
      ...clipboard.actions,
    }),
    [
      saveUnder,
      objectActions,
      adding.actions,
      restyle,
      arrange,
      align,
      links.actions,
      clipboard.actions,
    ],
  );
  const drawings = useMemo(() => {
    const sum = new Map(text.drawings);
    for (const [page, count] of edits.drawings) sum.set(page, (sum.get(page) ?? 0) + count);
    return sum;
  }, [text.drawings, edits.drawings]);
  const { addShape } = edits;
  const toContent = useCallback(
    (index: number, shape: ToolShape, look: ToolLook) => {
      if (!writable || !editing || !isContentKind(shape.kind)) return false;
      const entry = AddedShape.of(shape.kind, shape, {
        stroke: look.colour,
        opacity: look.opacity,
        lineWidth: shape.width,
        ...(look.lineStyle ? { lineStyle: look.lineStyle } : {}),
        ...(look.fill ? { fill: look.fill } : {}),
      });
      // Taken, though not written, so a refused shape never falls through to a mark.
      if (entry) addShape(index, entry);
      return true;
    },
    [writable, editing, addShape],
  );
  return {
    ...{
      edits,
      actions,
      pictures: adding,
      drawings,
      toContent,
      onKey: clipboard.onKey,
      land: clipboard.land,
    },
    colours: restyle?.colours ?? null,
    linkEdits,
    linking: links.linking,
    linkEditor: links.editor,
    linkProperties: links.properties,
  };
}

const isContentKind = (kind: string): kind is AddedShapeKind =>
  ADDED_SHAPE_KINDS.includes(kind as AddedShapeKind);
