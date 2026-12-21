'use client';

// The page the Object tool's selection is on, as Arranging reckons with it (docs/specs/035-pdf-documents/objects.md
// "Arranging"): its own pictures and shapes and how many objects its content holds, for Order; and its box as it is
// drawn, for Align with one selected. Read once a page selected on, again for another engine.
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { ObjectBounds, PageInfo, PdfEngine } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { pageBoxOf } from './usePdfPictures';
import type { PdfObjectEdits, PdfObjectName } from './usePdfObjectEdits';

/** The selected page as read: its index, its own objects' names, its content's object count and its box. */
export type PdfObjectPage = {
  readonly page: number;
  readonly names: readonly PdfObjectName[];
  readonly count: number;
  readonly box: ObjectBounds | null;
};

type Read = { readonly page: PdfObjectPage; readonly engine: object };

/** The page selected on in Editing with the tool in hand, as read; null before it is read, or with none selected. */
export function usePdfObjectPage(
  edits: Pick<PdfObjectEdits, 'tool' | 'selection'>,
  engine: Pick<PdfEngine, 'pageObjects' | 'pageMatrix'> | null,
  pages: readonly Pick<PageInfo, 'width' | 'height'>[] | null,
  editing: boolean,
): PdfObjectPage | null {
  const { tool, selection } = edits;
  const inHand = useSyncExternalStore(tool.subscribe, tool.inHand, () => false);
  const chosen = useSyncExternalStore(selection.subscribe, selection.get, () => null);
  const [read, setRead] = useState<Read | null>(null);
  const page = editing && inHand ? chosen?.page : undefined;
  const shown = page === undefined ? undefined : pages?.[page];

  useEffect(() => {
    if (page === undefined || !engine || !shown) return undefined;
    if (read?.page.page === page && read.engine === engine) return undefined;
    let gone = false;
    Promise.all([engine.pageObjects(page), engine.pageMatrix(page)])
      .then(([answer, matrix]) => {
        if (gone || !answer) return;
        const names = answer.objects.map(({ name }) => name);
        const box = matrix ? pageBoxOf(matrix, shown) : null;
        setRead({ page: { page, names, count: answer.count, box }, engine });
      })
      .catch((error: unknown) => debugLog(`[pdf] objects-failed page=${page + 1}`, error));
    return () => {
      gone = true;
    };
  }, [page, engine, shown, read]);

  return read && read.page.page === page && read.engine === engine ? read.page : null;
}
