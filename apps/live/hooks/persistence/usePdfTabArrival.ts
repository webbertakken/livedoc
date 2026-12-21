'use client';

// A PDF dropped or pasted on an open canvas document joins it as a PDF tab
// (docs/specs/035-pdf-documents/files-print-and-sync.md "On an open canvas document"): after the others, unselected,
// with a toast whose Open selects it while it is still in the document.
import type { Tab } from '@livedoc/document';
import { useLatest } from '@/hooks/ui/useLatest';
import type { useToast } from '@/hooks/ui/useToast';
import { addArrivedPdfTab, type PdfTabWay } from '@/lib/pdf-document/pdf-tab-from-file';

export function usePdfTabArrival(deps: {
  tabs: Tab[];
  ownerId: string;
  documentId: string | null;
  shareCode: string | null;
  /** This session may add tabs: an Editor whose link reaches the whole document. */
  mayAddTabs: boolean;
  createTab: (name: string) => Tab;
  commitTabs: (mapTabs: (tabs: Tab[]) => Tab[]) => void;
  markTabLoaded: (id: string) => void;
  /** Selects a tab outside the canvas, as one added from the add menu is. */
  land: (tab: Tab) => void;
  toast: ReturnType<typeof useToast>;
}): (file: File, way: PdfTabWay) => void {
  const tabs = useLatest(deps.tabs);
  return (file, way) => {
    const { documentId, commitTabs, markTabLoaded, land } = deps;
    if (!documentId) return;
    void addArrivedPdfTab(
      {
        ownerId: deps.ownerId,
        documentId,
        shareCode: deps.shareCode,
        tabId: deps.createTab('').id,
        toast: deps.toast,
        mayAddTabs: deps.mayAddTabs,
        join: (tab) => {
          commitTabs((ts) => (ts.some((t) => t.id === tab.id) ? ts : [...ts, tab]));
          markTabLoaded(tab.id);
        },
        open: (tabId) => {
          const tab = tabs.current.find((t) => t.id === tabId);
          if (tab) land(tab);
        },
      },
      file,
      way,
    );
  };
}
