// The add menu's PDF from a file, as the editor starts it (docs/specs/035-pdf-documents/pdf-document.md "A PDF tab
// from a file"): the chooser, the word for a slow one, a refusal said, the stored tab landed. A PDF dropped or pasted
// on a canvas joins the same way, unselected, with a toast to open it (files-print-and-sync.md "On an open canvas
// document"). What reads, hashes and sends the file loads with the first file taken, never with the editor.
import type { Tab } from '@livedoc/document';
import type { ToastActionSpec } from '@/components/toast/toast-queue';
import { debugLog } from '@/lib/debug-log';
import { isOfflineId } from '@/lib/offline/offline-store';
import { pickFile } from '@/lib/pick-file';
import { track } from '@/lib/telemetry';
import { toastName } from '@/lib/toast-name';

export const PDF_TAB_ACCEPT = 'application/pdf,.pdf';

/** (default) How long adding a PDF tab may take before a toast says so. Safe range: 300 to 5,000 ms. */
export const PDF_TAB_NOTICE_MS = 1_000;

export const PDF_TAB_UPLOADING = 'Uploading the PDF…';

/** (default) Said when the file could not be taken at all (the code that takes it did not load). */
export const PDF_TAB_FAILED = "This PDF couldn't be added. Try again.";

export type PdfTabFromFile = {
  ownerId: string;
  documentId: string;
  shareCode: string | null;
  /** The id the new tab takes. */
  tabId: string;
  toast: { info: (message: string) => void; error: (message: string) => void };
  /** Puts the stored tab in the document, after the others, and selects it. */
  land: (tab: Tab) => void;
};

/** (default) Said on a link to one tab, which may not add tabs. */
export const PDF_TAB_ON_ONE_TAB_LINK = "This link can't add tabs.";

/** (default) Said in a document kept in This Browser, which holds no PDF tab. */
export const PDF_TAB_IN_THIS_BROWSER = 'A PDF tab needs a document stored on LiveDoc.';

/** How a PDF arrived on an open canvas document. */
export type PdfTabWay = 'drop' | 'paste';

/** A PDF dropped or pasted on an open canvas document: who adds it, and how the tab joins and opens. */
export type PdfTabArrival = Omit<PdfTabFromFile, 'land' | 'toast'> & {
  toast: PdfTabFromFile['toast'] & {
    action: (spec: ToastActionSpec) => void;
    dismissAction: (key: string) => void;
  };
  /** This session may add tabs: an Editor whose link reaches the whole document. */
  mayAddTabs: boolean;
  /** Puts the stored tab in the document, after the others, leaving the selection as it is. */
  join: (tab: Tab) => void;
  /** Selects the tab, when it is still in the document. */
  open: (tabId: string) => void;
};

/** Stores the file and the tab naming it; the tab, or null when it was refused or failed, which is said. */
async function storePdfTab(
  deps: Omit<PdfTabFromFile, 'land'>,
  file: Pick<File, 'name' | 'size' | 'arrayBuffer'>,
): Promise<Tab | null> {
  const notice = setTimeout(() => deps.toast.info(PDF_TAB_UPLOADING), PDF_TAB_NOTICE_MS);
  try {
    const { addPdfTab, PDF_ARRIVAL_COPY } = await import('./add-pdf-tab');
    const added = await addPdfTab(deps, file, deps.tabId);
    if (added.ok) return added.tab;
    deps.toast.error(PDF_ARRIVAL_COPY[added.refusal]);
  } catch (error) {
    console.warn('[pdf] add failed', String(error));
    deps.toast.error(PDF_TAB_FAILED);
  } finally {
    clearTimeout(notice);
  }
  return null;
}

/** Opens the chooser and adds the chosen PDF as a tab; a chooser left adds nothing and says nothing. */
export async function addPdfTabFromChooser(deps: PdfTabFromFile): Promise<void> {
  const file = await pickFile(PDF_TAB_ACCEPT);
  if (!file) return;
  const tab = await storePdfTab(deps, file);
  if (!tab) return;
  deps.land(tab);
  track('Tab', 'Created', 'Pdf');
  track('Pdf', 'Imported', 'Tab');
  debugLog('[tabs] added', { tabId: tab.id, choice: 'pdf' });
}

/** The toast a PDF tab that joined unselected says, with Open. */
export const pdfTabJoinedMessage = (name: string): string =>
  `${toastName(name) ?? 'The PDF'} was added as a PDF tab.`;

/**
 * Adds a PDF dropped or pasted on an open canvas document as a tab, unselected, and says so with Open. Refused,
 * with a word, on a link to one tab and in a document kept in This Browser.
 */
export async function addArrivedPdfTab(
  deps: PdfTabArrival,
  file: Pick<File, 'name' | 'size' | 'arrayBuffer'>,
  way: PdfTabWay,
): Promise<void> {
  if (!deps.mayAddTabs) {
    debugLog('[pdf] tab-refused why=link');
    deps.toast.info(PDF_TAB_ON_ONE_TAB_LINK);
    return;
  }
  if (await isOfflineId(deps.documentId)) {
    debugLog('[pdf] tab-refused why=browser');
    deps.toast.info(PDF_TAB_IN_THIS_BROWSER);
    return;
  }
  const tab = await storePdfTab(deps, file);
  if (!tab) return;
  deps.join(tab);
  track('Tab', 'Created', 'Pdf');
  if (way === 'drop') track('Pdf', 'Imported', 'Drop');
  else track('Pdf', 'Imported', 'Paste');
  debugLog('[tabs] added', { tabId: tab.id, choice: 'pdf', way });
  const key = `pdf-tab-joined:${tab.id}`;
  deps.toast.action({
    key,
    message: pdfTabJoinedMessage(tab.name),
    actions: [
      {
        label: 'Open',
        ariaLabel: `Open the PDF tab ${toastName(tab.name) ?? ''}`.trimEnd(),
        onSelect: () => {
          deps.toast.dismissAction(key);
          deps.open(tab.id);
        },
      },
    ],
  });
}
