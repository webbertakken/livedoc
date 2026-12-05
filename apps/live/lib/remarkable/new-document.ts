// A reMarkable notebook as a document of its own (docs/specs/020-import-export/remarkable-import.md "Documents"): each
// page landed through the one landing (@livedoc/board-scene) as a tab that opens in Sketch mode, in page order, named
// "Page N"; a page that cannot be read or land is named beside the others, which still land; a notebook none of whose
// pages lands is refused whole, with its first page's words. The foundation's new-document target (importDocuments)
// makes the document.
import { layerFingerprint, type Tab } from '@livedoc/document';
import { isDocumentDate, type NotebookOriginPage } from '@livedoc/api-schema';
import { addReports, EMPTY_REPORT } from '@livedoc/board-scene/report';
import { landNotebook, RM_REJECTION_COPY, type RmNotebook } from '@livedoc/remarkable';
import {
  finishLanding,
  type ImportDocumentSource,
  type LandingSeams,
} from '@/lib/board-scene-import';
import { debugLog } from '@/lib/debug-log';

const iso = (ms: number | undefined) => (ms === undefined ? undefined : new Date(ms).toISOString());

export function remarkableDocumentSource(
  notebook: RmNotebook,
  o: { ownerId: string; offline: boolean } & LandingSeams,
): ImportDocumentSource {
  const createdAt = iso(notebook.createdAt);
  const modifiedAt = iso(notebook.modifiedAt);
  return {
    name: notebook.name,
    kind: 'whiteboard',
    tooBig: RM_REJECTION_COPY['notebook-too-big'],
    ...(createdAt !== undefined ? { createdAt } : {}),
    ...(modifiedAt !== undefined ? { modifiedAt } : {}),
    prepare: async (onProgress) => {
      const tabs: Tab[] = [];
      const pages: NotebookOriginPage[] = [];
      const failures: { title: string; message: string }[] = [];
      let report = EMPTY_REPORT;
      for (const page of landNotebook(notebook, {
        mintId: () => crypto.randomUUID(),
        log: debugLog,
      })) {
        if (!page.ok) {
          debugLog('[remarkable] page refused', { page: page.number, rejection: page.rejection });
          failures.push({ title: `${notebook.name}, Page ${page.number}`, message: page.message });
          continue;
        }
        const landed = {
          elements: page.tab.elements,
          imageRequests: [],
          report: page.report,
          tabPatch: page.tab,
        };
        const done = await finishLanding(landed, {
          ownerId: o.ownerId,
          documentId: null,
          offline: o.offline,
          whiteboard: true,
          tabFont: undefined,
          onProgress,
          ...(o.createImageSession ? { createImageSession: o.createImageSession } : {}),
          ...(o.hugText ? { hugText: o.hugText } : {}),
        });
        const { name, opensIn, backgroundPattern } = landed.tabPatch;
        const tabId = crypto.randomUUID();
        // A created tab starts at revision 1 (agent-changesets.md CS2).
        pages.push({
          pageId: page.pageId,
          tabId,
          rev: 1,
          fingerprint: layerFingerprint(done.elements),
        });
        tabs.push({
          id: tabId,
          name,
          opensIn,
          backgroundPattern,
          elements: done.elements,
          templateChosen: true,
        });
        report = addReports(report, landed.report);
      }
      if (tabs.length === 0) return { error: failures[0]!.message };
      const modified = notebook.modifiedAt;
      // An origin needs a modified date the api takes (a document date); without one the document records none.
      const origin = isDocumentDate(modified, Date.now())
        ? { notebookOrigin: { notebookId: notebook.id, modifiedAt: modified, pages } }
        : {};
      return { tabs, report, ...(failures.length > 0 ? { failures } : {}), ...origin };
    },
  };
}
