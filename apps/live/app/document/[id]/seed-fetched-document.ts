import type { WorkbookRecord } from '@livedoc/sheets';
import type { SavedItemTypes } from '@/lib/api/item-types';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import type { Tab } from '@livedoc/document';
import type { LiveDoc } from '@livedoc/api-schema';
import { apiLoadTabRevisioned } from '@/lib/api-client';
import { track } from '@/lib/telemetry';
import type { DocumentOpenedDates } from '@/lib/office/office-details';
import { firstTabToLoad, isTabOutOfScope } from '@/lib/tab-scope';
import { revealDrawingPicture } from '@/lib/text-document/text-document-drawing-reveal';
import { loadKindFamiliesFor } from '@/lib/element-kinds/load-for';
import { loadCanvasCode } from '@/lib/canvas-code/canvas-code';
import { listedTabIdFor, listedTabs, surfaceOf } from '@livedoc/document';
import { placeholdersFromSummaries } from './editor-page-helpers';

type SetState<T> = Dispatch<SetStateAction<T>>;

// The common "seed the editor from a fetched document" body shared by
// useIdentityBootstrap's two arrival branches (share-code visitor and
// owner URL), which used to carry it twice: placeholder tabs + the
// eager first-tab fetch, the autosave "last saved" mirror, the document
// name, the #t=<id> hash tab pick, and the shareable / team / owner
// fields. The branches keep what genuinely differs — isOwner / session
// role / share-code bookkeeping and the identity-prompt rules.
export function makeSeedFetchedDocument(deps: {
  activeId: string;
  // Whether this editor's first-tab read is an open of the document, for the reader's Home
  // (docs/specs/013-workspace/explorer-home.md "Opens"): true in the editor, false in an embed.
  recordOpen: boolean;
  resetTabs: Dispatch<SetStateAction<Tab[]>>;
  lastSavedTabsRef: MutableRefObject<Tab[]>;
  lastSavedNameRef: MutableRefObject<string>;
  loadedTabIdsRef: MutableRefObject<Set<string>>;
  // Records what the first tab holds of the changesets (useChangesetSeen).
  noteChangesetSeen: (tabId: string, rev: number) => void;
  setActiveId: SetState<string>;
  setDocumentName: SetState<string>;
  // The stored slide deck (docs/specs/012-collaboration/presentation-mode.md), handed on for useSlideDeck to parse.
  setDocumentPresentation: SetState<string | null>;
  // The type catalogue (docs/specs/026-plan/item-types.md), null for the default types, and its revision.
  setDocumentItemTypes: SetState<SavedItemTypes>;
  // The workbook record, when the document is a spreadsheet (docs/specs/029-sheets/sheet-store.md).
  setDocumentWorkbook: SetState<WorkbookRecord | null>;
  setDocumentOwnerColor: SetState<string | null>;
  setDocumentOwnerId: SetState<string | null>;
  setDocumentOwnerName: SetState<string | null>;
  setDocumentOpenedDates: SetState<DocumentOpenedDates | null>;
  setDocumentShareable: SetState<boolean>;
  setDocumentShareCode: SetState<string | null>;
  setDocumentTeamId: SetState<string | null>;
  // Copy out (docs/specs/013-workspace/copy-out.md): absent from an older api reads as on.
  setViewersCopyOut: SetState<boolean>;
  setLoadedExistingDocument: SetState<boolean>;
  setLoadedTabIds: SetState<Set<string>>;
}) {
  const {
    activeId,
    recordOpen,
    resetTabs,
    lastSavedTabsRef,
    lastSavedNameRef,
    loadedTabIdsRef,
    noteChangesetSeen,
    setActiveId,
    setDocumentName,
    setDocumentPresentation,
    setDocumentItemTypes,
    setDocumentWorkbook,
    setDocumentOwnerColor,
    setDocumentOwnerId,
    setDocumentOwnerName,
    setDocumentOpenedDates,
    setDocumentShareable,
    setDocumentShareCode,
    setDocumentTeamId,
    setViewersCopyOut,
    setLoadedExistingDocument,
    setLoadedTabIds,
  } = deps;
  // `tabShareCode` is the share code the per-tab fetch presents as
  // authorisation: the visitor's session code, or null for the owner.
  //
  // `tabScope` is the one tab a tab-scoped share link opens
  // (docs/specs/013-workspace/tab-scoped-share-links.md): that tab is fetched eagerly and made active,
  // wherever it sits in the bar. Null = the first tab, as for everyone else.
  return async (
    selfId: string,
    fetched: LiveDoc,
    tabShareCode: string | null,
    tabScope: string | null,
    // The first tab as the open read carried it (apiOpenDocument), already recorded as the open; absent when the
    // read carried none, and then the tab is read here (docs/specs/016-platform/web-performance.md "The open is one
    // read").
    opened?: { tab: Tab; rev: number } | null,
  ) => {
    // Lazy per-tab fetch (docs/specs/006-document/per-tab-storage.md): the active tab (first in the
    // summaries, or the scoped one) gets its full payload inline so the first
    // paint has real content; the rest land as placeholders and the
    // lazy-load effect fetches each one when the user switches.
    const placeholderTabs: Tab[] = placeholdersFromSummaries(fetched.tabs);
    // A text document's drawing tabs are never the first (docs/specs/034-text-documents/objects.md "Never counted").
    const firstId = firstTabToLoad(listedTabs(fetched.tabs), tabScope);
    const firstIndex = placeholderTabs.findIndex((t) => t.id === firstId);
    if (firstId && firstIndex >= 0) {
      const carried = opened?.tab.id === firstId ? opened : null;
      const loaded =
        carried ??
        (await apiLoadTabRevisioned(selfId, fetched.id, firstId, tabShareCode, {
          open: recordOpen,
        }).catch(() => null));
      const first = loaded?.tab ?? null;
      // The board draws every element with its own face in its first frame (docs/specs/016-platform/web-performance.md
      // "At the open"): the tab is put in place once its families are in, which the early reads already asked for,
      // and, for a canvas tab, the canvas's code (docs/specs/006-document/kinds-outside-the-canvas.md).
      if (first)
        await Promise.all([
          loadKindFamiliesFor(first, 'tab'),
          surfaceOf(first, !!fetched.workbook) === null ? loadCanvasCode('open') : null,
        ]);
      // Only mark the tab loaded when the eager fetch actually
      // returned content. If it failed (e.g. a transient 403 from
      // a request that raced ahead of the session token / session
      // share code being wired up), leave it OUT of the loaded set
      // so the lazy-load effect retries it once auth is in place.
      // Marking it loaded regardless used to leave the first tab
      // permanently blank while later tabs — fetched through that
      // effect after bootstrap — loaded fine.
      if (first) {
        placeholderTabs[firstIndex] = first;
        noteChangesetSeen(firstId, loaded!.rev);
        loadedTabIdsRef.current.add(firstId);
        setLoadedTabIds((prev) => new Set(prev).add(firstId));
        // Telemetry (docs/specs/017-telemetry/telemetry.md): the first tab's content was fetched.
        // Subsequent tabs count via usePerTabLoad on switch.
        track('Tab', 'Loaded');
      }
    }
    resetTabs(placeholderTabs);
    // Seed the autosave's "last saved" mirror with the hydrated
    // state so the first save-cycle treats it as unchanged.
    // Otherwise the autosave would diff the EMPTY-elements
    // placeholders against an empty [] baseline and PUT them
    // back to the server, wiping every other tab's content
    // before the lazy-load could populate it.
    lastSavedTabsRef.current = placeholderTabs;
    lastSavedNameRef.current = fetched.name;
    setDocumentName(fetched.name);
    setDocumentPresentation(fetched.presentation ?? null);
    // As stored: the Plan part reads it (useItemTypes), keeping it only when valid.
    setDocumentItemTypes({
      itemTypes: fetched.itemTypes ?? null,
      itemTypesRev: fetched.itemTypesRev ?? 0,
    });
    setDocumentWorkbook(fetched.workbook ?? null);
    // Prefer the tab id pinned in the URL fragment (#t=<id>) when
    // it points at a real loaded tab — round-trips the user back
    // to whichever tab they last had open before a refresh. A drawing tab's address opens its text document tab
    // (docs/specs/034-text-documents/objects.md "A drawing tab"), its picture shown ("The document around it").
    {
      const hashMatch = window.location.hash.match(/t=([^&]+)/);
      const hashedId = hashMatch ? listedTabIdFor(placeholderTabs, hashMatch[1]!) : null;
      const pickFromHash =
        hashedId &&
        placeholderTabs.some((t) => t.id === hashedId) &&
        !isTabOutOfScope(hashedId, tabScope);
      setActiveId(pickFromHash ? hashedId : (firstId ?? activeId));
      if (pickFromHash && hashMatch && hashMatch[1] !== hashedId)
        revealDrawingPicture(hashedId, hashMatch[1]!);
    }
    setLoadedExistingDocument(true);
    setDocumentShareable(fetched.shareable);
    setDocumentTeamId(fetched.teamId ?? null);
    setDocumentShareCode(fetched.shareCode);
    setDocumentOwnerId(fetched.ownerId);
    setDocumentOwnerName(fetched.ownerName ?? null);
    setViewersCopyOut(fetched.viewersCopyOut !== false);
    setDocumentOwnerColor(fetched.ownerColor ?? null);
    setDocumentOpenedDates({
      createdAt: fetched.createdAt,
      savedAt: fetched.savedAt,
      notebookSyncedAt: fetched.notebookOrigin?.syncedAt ?? null,
    });
    // Telemetry (docs/specs/017-telemetry/telemetry.md): an existing document was opened — every open,
    // owner URL or share URL, the counterpart to Document/Created.
    track('Document', 'Loaded');
  };
}
