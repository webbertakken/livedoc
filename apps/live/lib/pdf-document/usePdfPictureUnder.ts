'use client';

// The picture under the pointer on a PDF's pages (docs/specs/035-pdf-documents/objects.md "Pictures": Save picture in
// the context menu): the topmost picture, as it stands with the edits, under where the pointer last moved or pressed
// on the pages, in any mode, so the context menu knows as it opens whether to offer Save picture. A page's own
// objects and the matrix its view is drawn with are read once the pointer first passes over it, again for another
// engine or another turn of the view. Off the pages, on its way to the context menu, the pointer keeps the picture:
// a press on a page always tells it afresh, so the menu never reads one from elsewhere.
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ObjectOrder,
  ObjectPlace,
  PageView,
  type PageInfo,
  type PageMatrix,
  type PageObject,
  type PagePoint,
  type PdfEngine,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { reachesOutline } from './pdf-object-gesture';
import type { PdfObjectChosen } from './pdf-object-selection';
import { objectKey, type PdfObjectEdits } from './usePdfObjectEdits';
import { orderedObjects } from './usePdfObjectOrder';

/** A page as read for its pictures: its own objects, its content's object count and its view's matrix. */
type PageRead = {
  readonly objects: readonly PageObject[];
  readonly count: number;
  readonly matrix: PageMatrix;
};

/**
 * The topmost picture at `at` on page `page`, as the edits place, order, add and delete them; null where none is.
 */
export function pictureAt(
  edits: Pick<PdfObjectEdits, 'removed' | 'added' | 'orders' | 'places'>,
  page: number,
  read: Pick<PageRead, 'objects' | 'count'>,
  at: PagePoint,
): PageObject | null {
  const listed = [
    ...read.objects.filter((object) => !edits.removed.has(objectKey(page, object.name))),
    ...(edits.added.get(page) ?? []),
  ];
  const byName = new Map(listed.map((object) => [object.name, object]));
  const ranked = orderedObjects(edits, {
    page,
    names: read.objects.map(({ name }) => name),
    count: read.count,
  });
  const topmostFirst = ObjectOrder.sorted(ranked).reverse();
  for (const { name } of topmostFirst) {
    const object = byName.get(name);
    if (object?.kind !== 'picture') continue;
    const corners = ObjectPlace.corners(edits.places.get(objectKey(page, name)), object.bounds);
    if (reachesOutline(corners, at, 0)) return object;
  }
  return null;
}

export function usePdfPictureUnder({
  pagesElement,
  engine,
  pages,
  edits,
}: {
  pagesElement: HTMLElement | null;
  engine: Pick<PdfEngine, 'pageObjects' | 'pageMatrix'> | null;
  pages: readonly Pick<PageInfo, 'width' | 'height'>[] | null;
  edits: Pick<PdfObjectEdits, 'removed' | 'added' | 'orders' | 'places'>;
}): PdfObjectChosen | null {
  // The picture under the pointer, with the engine it was read from: another engine's is none.
  const [found, setFound] = useState<{ engine: object; under: PdfObjectChosen } | null>(null);
  const setUnder = useCallback(
    (under: PdfObjectChosen | null) =>
      setFound((before) =>
        before?.under.page === under?.page &&
        before?.under.object.name === under?.object.name &&
        before?.engine === engine
          ? before
          : under && engine
            ? { engine, under }
            : null,
      ),
    [engine],
  );
  // Each page read, by its index and its view's turns; a read under way holds null.
  const reads = useRef(new Map<string, PageRead | null>());
  const latest = useRef(edits);
  useEffect(() => {
    latest.current = edits;
  });
  useEffect(() => {
    reads.current = new Map();
  }, [engine]);

  const pointed = useCallback(
    (event: PointerEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      const sheet = target?.closest<HTMLElement>('[data-pdf-page]');
      const index = sheet ? Number(sheet.dataset.pdfPage) - 1 : -1;
      const info = pages?.[index];
      // Over what is no page (the menu opened over the pages, a gap): the picture stays as it was.
      if (!sheet) return undefined;
      if (!engine || !info) return setUnder(null);
      const turns = Number(sheet.dataset.pdfPageTurns || 0);
      const key = `${index}:${turns}`;
      const read = reads.current.get(key);
      if (read === undefined) {
        reads.current.set(key, null);
        void Promise.all([engine.pageObjects(index), engine.pageMatrix(index, turns as 0)])
          .then(([objects, matrix]) => {
            if (objects && matrix)
              reads.current.set(key, { objects: objects.objects, count: objects.count, matrix });
          })
          .catch((error: unknown) => debugLog(`[pdf] objects-failed page=${index + 1}`, error));
      }
      if (!read) return setUnder(null);
      // The page as it shows, turned a quarter or not: the view space's size.
      const across = turns % 180 === 0 ? info.width : info.height;
      const up = turns % 180 === 0 ? info.height : info.width;
      const box = sheet.getBoundingClientRect();
      const at = PageView.toPage(read.matrix, {
        x: ((event.clientX - box.left) / (box.width || 1)) * across,
        y: ((event.clientY - box.top) / (box.height || 1)) * up,
      });
      const picture = at ? pictureAt(latest.current, index, read, at) : null;
      setUnder(picture ? { page: index, object: picture } : null);
    },
    [engine, pages, setUnder],
  );

  useEffect(() => {
    if (!pagesElement) return undefined;
    pagesElement.addEventListener('pointermove', pointed);
    pagesElement.addEventListener('pointerdown', pointed, true);
    return () => {
      pagesElement.removeEventListener('pointermove', pointed);
      pagesElement.removeEventListener('pointerdown', pointed, true);
    };
  }, [pagesElement, pointed]);

  return found && found.engine === engine ? found.under : null;
}
