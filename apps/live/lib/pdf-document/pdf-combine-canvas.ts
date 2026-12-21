// A canvas tab written as PDF to join Combine files (docs/specs/035-pdf-documents/organising-pages.md "Combining
// files"): as File > Download > PDF writes it with the export panel's first choices, its pictures and the tabs its
// windows show fetched first (docs/specs/009-elements/tab-window.md "Exports"), so nothing draws as a placeholder that
// the canvas shows.
import type { Tab } from '@livedoc/document';
import { tabWindowArts, tabWindowTargets } from '@/components/dialogs/useTabWindowExport';
import { apiLoadTab } from '@/lib/api/tabs';
import { exportTabAsPdf } from '@/lib/export-tab-pdf';
import { IMAGE_EXPORT_FIRST, loadTabImages } from '@/lib/export-tab';
import { ensureIconCatalogs } from '@/lib/icon-registry';
import { tabDrawingFontIdsOf } from '@/lib/tab-drawing';
import type { CombineDocumentSource } from './pdf-combine-documents';

export async function combineCanvasPdf(
  tab: Tab,
  source: CombineDocumentSource,
): Promise<Uint8Array<ArrayBuffer>> {
  const context = { ownerId: source.ownerId, documentId: source.documentId, shareCode: null };
  await ensureIconCatalogs();
  const shown = (
    await Promise.all(
      tabWindowTargets(tab).map((id) =>
        apiLoadTab(source.ownerId, source.documentId, id, null).catch(() => null),
      ),
    )
  ).filter((each): each is Tab => each !== null);
  const [images, shownImages] = await Promise.all([
    loadTabImages(tab, context),
    Promise.all(shown.map(async (each) => [each.id, await loadTabImages(each, context)] as const)),
  ]);
  const arts = tabWindowArts(tab.id, tabWindowTargets(tab), shown, new Map(shownImages));
  const blob = await exportTabAsPdf(tab, {
    ...IMAGE_EXPORT_FIRST,
    images,
    resolveTabWindow: (el) => (el.windowTabId ? arts.get(el.windowTabId) : undefined),
    tabWindowFontIds: shown.flatMap(tabDrawingFontIdsOf),
  });
  return new Uint8Array(await blob.arrayBuffer());
}
