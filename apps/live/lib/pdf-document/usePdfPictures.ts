'use client';

// A PDF page's pictures as Editing adds and changes them (docs/specs/035-pdf-documents/objects.md "Pictures"):
// Insert > Picture opens the file chooser and puts the picture on the page in view; a picture file dropped on a page
// lands where it was dropped, one pasted on the page in view. One too large is added smaller only once asked. Each
// added is selected with the Object tool in hand and its alt text asked at once. With a picture selected, Format >
// Replace picture, Alt text and Save picture act on it. A refusal is said in the spec's words. An Editor's alone.
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  AddedPicture,
  ObjectAlt,
  ObjectName,
  PageView,
  type ObjectBounds,
  type PageInfo,
  type PageObject,
  type PagePictureBytes,
  type PagePoint,
  type PageTurns,
  type PdfEngine,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { downloadBlob } from '@/lib/download-blob';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';
import { browserPictureDrawing } from './custom-stamp-drawing';
import type { PictureDrawing } from './custom-stamp-picture';
import type { ReadPicture } from './download-pdf';
import type { FieldPictureSend } from './pdf-field-picture';
import { INSERT_PICTURE, PICTURE_ALT_TEXT, REPLACE_PICTURE, SAVE_PICTURE } from './pdf-menus';
import {
  addPagePicture,
  PAGE_PICTURE_ACCEPT,
  PAGE_PICTURE_COPY,
  type PagePictureKept,
} from './pdf-page-picture';
import { PdfObjectSelection, type PdfObjectChosen } from './pdf-object-selection';
import { PdfView } from './pdf-view';
import { startPdfEngineWorker } from './pdf-engine-client';
import { objectKey, type PdfObjectEdits, type PictureAdding } from './usePdfObjectEdits';

/** What a person sees when a picture is not saved (objects.md "Errors"). */
export const SAVE_PICTURE_FAILED = 'That picture couldn’t be saved. Try again.';

/** Where a picture is put: on a page, centred where it was dropped, else on the page's middle. */
type Landing = { readonly page: number; readonly at?: PagePoint };

/** A picture waiting on the person: past its limits, to be added smaller once they ask. */
type Larger = {
  readonly bytes: Uint8Array<ArrayBuffer>;
  readonly put: (kept: Extract<PagePictureKept, { ok: true }>) => void;
};

export type PdfPictures = {
  /** Insert > Picture and Format's Replace picture, Alt text and Save picture, where they may run. */
  readonly actions: OfficeActions;
  /** The alt text asked of a picture: its description now; null while none is asked. */
  readonly asking: { readonly alt: string; readonly apply: (alt: string) => void } | null;
  readonly closeAsking: () => void;
  /** Whether a picture too large waits to be added smaller. */
  readonly larger: boolean;
  readonly scaleDown: () => void;
  readonly cancelLarger: () => void;
  /** A picture saved as the file holds it, or as it was added or put in its place (objects.md "Save picture"). */
  readonly save: (picture: PdfObjectChosen) => Promise<void>;
};

/** Asks the person for one picture file; its bytes, or null where they chose none. */
function choosePagePicture(): Promise<Uint8Array<ArrayBuffer> | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = PAGE_PICTURE_ACCEPT;
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (!file) return resolve(null);
      void file.arrayBuffer().then(
        (buffer) => resolve(new Uint8Array(buffer)),
        () => resolve(null),
      );
    });
    input.addEventListener('cancel', () => resolve(null));
    input.click();
  });
}

/** The first picture file among a drop's or a paste's, or none. */
export function pictureFileOf(files: FileList | readonly File[] | null | undefined): File | null {
  return [...(files ?? [])].find((file) => file.type.startsWith('image/')) ?? null;
}

/** A page's box in page space: its corners as shown, carried back by `matrix`; null where it carries nothing back. */
export function pageBoxOf(
  matrix: Parameters<typeof PageView.toPage>[0],
  shown: { width: number; height: number },
): ObjectBounds | null {
  const corners = [
    { x: 0, y: 0 },
    { x: shown.width, y: shown.height },
  ].map((corner) => PageView.toPage(matrix, corner));
  if (corners.some((corner) => !corner)) return null;
  const [one, two] = corners as [PagePoint, PagePoint];
  // Adding nothing turns a negative zero into zero.
  return [
    Math.min(one.x, two.x) + 0,
    Math.min(one.y, two.y) + 0,
    Math.max(one.x, two.x) + 0,
    Math.max(one.y, two.y) + 0,
  ];
}

/** A PNG of a picture's pixels, drawn by the browser. */
async function pngOf(picture: Extract<PagePictureBytes, { type: 'rgba' }>): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = picture.width;
  canvas.height = picture.height;
  canvas
    .getContext('2d')
    ?.putImageData(
      new ImageData(new Uint8ClampedArray(picture.pixels), picture.width, picture.height),
      0,
      0,
    );
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('the picture could not be encoded');
  return blob;
}

export function usePdfPictures({
  edits,
  engine,
  pages,
  page,
  turns,
  pagesElement,
  send,
  readPicture,
  documentName,
  editing,
  onProblem,
  drawing,
  choose = choosePagePicture,
}: {
  edits: PdfObjectEdits;
  engine: Pick<PdfEngine, 'pageMatrix' | 'objectPicture'> | null;
  pages: readonly PageInfo[] | null;
  // The page in view, by index.
  page: number;
  // How far this person turned their view.
  turns: PageTurns;
  pagesElement: HTMLElement | null;
  // Sends a picture's bytes for the document; null where the deployment stores no files.
  send: FieldPictureSend | null;
  readPicture: ReadPicture;
  documentName: string;
  // Whether this person may add and change page content now: an Editor, in Editing.
  editing: boolean;
  onProblem: (message: string) => void;
  drawing?: PictureDrawing<unknown>;
  choose?: () => Promise<Uint8Array<ArrayBuffer> | null>;
}): PdfPictures {
  const { selection } = edits;
  const chosen = useSyncExternalStore(selection.subscribe, selection.get, () => null);
  const drawn = useRef<PictureDrawing<unknown> | null>(drawing ?? null);
  const [asking, setAsking] = useState<PdfObjectChosen | null>(null);
  const [larger, setLarger] = useState<Larger | null>(null);
  const may = editing && send !== null && engine !== null && pages !== null;

  const keep = useCallback(
    async (bytes: Uint8Array<ArrayBuffer>, put: Larger['put'], smaller = false) => {
      if (!send) return;
      drawn.current ??= browserPictureDrawing(startPdfEngineWorker) as PictureDrawing<unknown>;
      const kept = await addPagePicture(bytes, drawn.current, send, smaller);
      if (kept.ok) put(kept);
      else if (kept.reason === 'larger') setLarger({ bytes, put });
      else onProblem(PAGE_PICTURE_COPY[kept.reason]);
    },
    [send, onProblem],
  );

  /** Where a picture of `pixels` lands: within its page's box, centred where it was dropped, else on its middle. */
  const boxFor = useCallback(
    async (pixels: { width: number; height: number }, { page: index, at }: Landing) => {
      const info = pages?.[index];
      const matrix = info && engine ? await engine.pageMatrix(index) : null;
      const box = info && matrix ? pageBoxOf(matrix, info) : null;
      return box ? AddedPicture.landing(pixels, box, at) : null;
    },
    [engine, pages],
  );

  const add = useCallback(
    (bytes: Uint8Array<ArrayBuffer>, how: PictureAdding, landing: Landing) =>
      keep(bytes, ({ picture }) => {
        void boxFor(picture, landing).then((box) => {
          const object = box ? edits.add(landing.page, picture, box, how) : null;
          if (!object) {
            debugLog(`[pdf] picture-refused reason=failed`);
            onProblem(PAGE_PICTURE_COPY.failed);
            return;
          }
          setAsking({ page: landing.page, object });
        });
      }),
    [keep, boxFor, edits, onProblem],
  );

  // A picture file dropped on a page lands where it was dropped; one pasted, on the page in view.
  useEffect(() => {
    if (!may || !pagesElement) return undefined;
    const files = (event: DragEvent) =>
      [...(event.dataTransfer?.items ?? [])].some(
        (item) => item.kind === 'file' && item.type.startsWith('image/'),
      );
    const onDragOver = (event: DragEvent) => {
      if (!files(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    };
    const onDrop = (event: DragEvent) => {
      const file = pictureFileOf(event.dataTransfer?.files);
      const shown = (event.target as Element | null)?.closest<HTMLElement>('[data-pdf-page]');
      if (!file || !shown) return;
      event.preventDefault();
      const index = Number(shown.dataset.pdfPage) - 1;
      const info = pages?.[index];
      if (!info) return;
      const rect = shown.getBoundingClientRect();
      const size = PdfView.sizeTurned(info, turns);
      const view = {
        x: ((event.clientX - rect.left) / (rect.width || 1)) * size.width,
        y: ((event.clientY - rect.top) / (rect.height || 1)) * size.height,
      };
      void Promise.all([file.arrayBuffer(), engine?.pageMatrix(index, turns)]).then(
        ([buffer, matrix]) => {
          const at = matrix ? (PageView.toPage(matrix, view) ?? undefined) : undefined;
          void add(new Uint8Array(buffer), 'Drop', { page: index, ...(at ? { at } : {}) });
        },
      );
    };
    const onPaste = (event: ClipboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, [contenteditable="true"]')) return;
      if (!pagesElement.contains(target) && target !== document.body) return;
      const file = pictureFileOf(event.clipboardData?.files);
      if (!file) return;
      event.preventDefault();
      void file.arrayBuffer().then((buffer) => add(new Uint8Array(buffer), 'Paste', { page }));
    };
    pagesElement.addEventListener('dragover', onDragOver);
    pagesElement.addEventListener('drop', onDrop);
    document.addEventListener('paste', onPaste);
    return () => {
      pagesElement.removeEventListener('dragover', onDragOver);
      pagesElement.removeEventListener('drop', onDrop);
      document.removeEventListener('paste', onPaste);
    };
  }, [may, pagesElement, pages, engine, turns, page, add]);

  const save = useCallback(
    async ({ page: index, object }: PdfObjectChosen) => {
      const named = edits.pictures.get(objectKey(index, object.name));
      const stored = ObjectName.parse(object.name);
      const name = `${documentName} picture`;
      try {
        if (named) {
          const bytes = await readPicture(named.key);
          const jpeg = named.type === 'jpeg';
          downloadBlob(
            new Blob([bytes], { type: jpeg ? 'image/jpeg' : 'image/png' }),
            `${name}.${jpeg ? 'jpg' : 'png'}`,
          );
          debugLog(`[pdf] picture-saved type=${named.type}`);
        } else {
          const held =
            stored && engine ? await engine.objectPicture(index, ObjectName.index(stored)) : null;
          if (!held) throw new Error('the picture was not read');
          if (held.type === 'image/jpeg')
            downloadBlob(new Blob([held.bytes], { type: held.type }), `${name}.jpg`);
          else downloadBlob(await pngOf(held), `${name}.png`);
          debugLog(`[pdf] picture-saved type=${held.type === 'image/jpeg' ? 'jpeg' : 'png'}`);
        }
        track('Pdf', 'Exported', 'Picture');
      } catch (error) {
        debugLog('[pdf] picture-save-failed', String(error));
        onProblem(SAVE_PICTURE_FAILED);
      }
    },
    [edits.pictures, documentName, readPicture, engine, onProblem],
  );

  const actions = useMemo((): OfficeActions => {
    if (!may) return {};
    const inserting: OfficeActions = {
      [INSERT_PICTURE]: {
        run: () =>
          void choose().then((bytes) => (bytes ? add(bytes, 'Insert', { page }) : undefined)),
      },
    };
    // One picture alone (objects.md "Several selected").
    const one = PdfObjectSelection.one(chosen);
    const picture = one && one.object.kind === 'picture' ? one : null;
    if (!picture) return inserting;
    return {
      ...inserting,
      [REPLACE_PICTURE]: {
        run: () =>
          void choose().then((bytes) =>
            bytes
              ? keep(bytes, (kept) => {
                  edits.replace(picture.page, picture.object, kept.picture);
                })
              : undefined,
          ),
      },
      [PICTURE_ALT_TEXT]: { run: () => setAsking(picture) },
      [SAVE_PICTURE]: { run: () => void save(picture) },
    };
  }, [may, chosen, choose, add, keep, edits, page, save]);

  const shownAlt = (object: PageObject, index: number) =>
    edits.alts.get(objectKey(index, object.name)) ?? object.alt ?? '';

  return {
    actions,
    asking: asking
      ? {
          alt: shownAlt(asking.object, asking.page),
          apply: (alt) => {
            edits.describe(asking.page, asking.object, ObjectAlt.of(alt));
            setAsking(null);
          },
        }
      : null,
    closeAsking: () => setAsking(null),
    larger: larger !== null,
    scaleDown: () => {
      const waiting = larger;
      setLarger(null);
      if (waiting) void keep(waiting.bytes, waiting.put, true);
    },
    cancelLarger: () => setLarger(null),
    save,
  };
}
