// Tab-lifecycle actions, lifted out of editor-page.tsx: add / import /
// rename / duplicate / delete / reorder tabs, the active-tab lock,
// linking a tab into another document, and clearing a tab's content.
//
// This is the busiest of the extracted hooks because tab lifecycle
// genuinely touches a lot: history (`commit` / `commitTabs`),
// selection state, telemetry, the confirm dialog + toasts, and the
// document list.
// The deps object reflects that — the page still owns all that state;
// this hook only relocates the handlers verbatim so the logic lives in
// one auditable place. No behaviour change.
//
// NOT here: document-level lifecycle (new / open / delete / duplicate /
// move-to-folder), the template-picker flow, and the panel-accordion
// helper — those are separate concerns that stay in the page (or move
// in their own pass).

import {
  defaultTabName,
  drawingTabIdsOf,
  isDefaultTabName,
  listedTabIdFor,
  listedTabs,
  newTabSeed,
  nextDrawingName,
} from '@livedoc/document';
import { boardsRenamedWithTab, planTitledWithTab, sheetIdsOn } from '@/lib/tab-named-plan';
import { withFormHeading } from '@/lib/form-tab';
import type { ImportedPlanItems, ImportOutcome } from '@/lib/import-tab';
import type { PlanTabImportResult } from '@/hooks/plan/usePlanTabImport';
import {
  normalizeFolderOrder,
  tabFolderName,
  truncateName,
  type EditorMode,
  type Element,
  type Tab,
  type TextDocumentFormat,
} from '@livedoc/document';
import { apiLinkTab } from '@/lib/api-client';
import { newTabOpening, type AddTabChoice } from '@/lib/new-tab-seed';
import { newTextDocumentTab } from '@livedoc/document';
import {
  TEXT_DOCUMENT_TAB_NAME,
  TEXT_DOCUMENT_TAB_NOT_STORED,
} from '@/lib/text-document/text-document-tab';
import { apiSaveTab } from '@/lib/api/tabs';
import { noteTextDocumentMade } from '@/lib/text-document/text-document-made';
import { addPdfTabFromChooser } from '@/lib/pdf-document/pdf-tab-from-file';
import { usePdfTabArrival } from './usePdfTabArrival';
import { PLAN_START_LANDING, setPlanStartLanding } from '@/lib/plan-start-landing';
import { track } from '@/lib/telemetry';
import { debugLog } from '@/lib/debug-log';
import type { PlanTabChoice } from '@/lib/plan-start-landing';

// The telemetry type each Plan row of the add menu sends (docs/specs/007-editor/editor-modes.md "Telemetry").
const ADD_TAB_EVENT: Readonly<Record<PlanTabChoice, string>> = {
  board: 'Board',
  sheet: 'Sheet',
  dashboard: 'Dashboard',
};
import { useBoardSceneImport } from './useBoardSceneImport';
import { remintTabElements, useTabImport } from './useTabImport';
import { trackTabFolderTransition } from './tab-folder-reporting';
import type { useConfirm } from '@/hooks/ui/useConfirm';
import type { useToast } from '@/hooks/ui/useToast';
import { toastName } from '@/lib/toast-name';

type TabActionsDeps = {
  tabs: Tab[];
  activeId: string;
  // The viewer's editor mode on the active tab (docs/specs/007-editor/editor-modes.md): a new tab opens in it.
  editorMode: EditorMode;
  // Whether the session may change the document's structure (its tabs): false for a view link and
  // for any tab-scoped link (docs/specs/013-workspace/tab-scoped-share-links.md).
  canEditStructure: boolean;
  // The owner's document list — read for the destination name when
  // linking a tab into another document.
  documentList: { id: string; name: string }[];
  // The local participant id (owner of the link request, and of any
  // images an import stores).
  ownerId: string;
  // The open document: an Offline Mode one embeds imported images.
  documentId: string | null;
  // The share link the session came by, sent with what a PDF tab from a file stores for the document.
  shareCode?: string | null;
  // Factory for a blank tab (kept in the page because the initial-state
  // initialiser also uses it).
  createTab: (name: string) => Tab;
  commit: (mapElements: (els: Element[]) => Element[]) => void;
  commitTabs: (mapTabs: (ts: Tab[]) => Tab[]) => void;
  // Mark a freshly-created tab as loaded so the lazy per-tab fetch
  // (docs/specs/006-document/per-tab-storage.md) skips it — a locally-created tab has no server row to
  // pull, so without this the canvas would flash its loading overlay
  // over the new (and never-resolving) tab.
  markTabLoaded: (id: string) => void;
  // Whether a tab's content has actually been fetched (docs/specs/006-document/per-tab-storage.md).
  // Duplicate must refuse a still-loading source: copying the empty
  // placeholder and marking the copy loaded persists a permanently
  // empty tab.
  isTabLoaded: (id: string) => boolean;
  setActiveId: (id: string) => void;
  setSelectedId: (id: string | null) => void;
  setEditingId: (id: string | null) => void;
  setFormatSourceId: (id: string | null) => void;
  // Surfaces an import parse error in the header (null clears it).
  setImportError: (message: string | null) => void;
  // Frames the tab once replaced content has rendered (useTabEntryEffects).
  requestFit: () => void;
  // Re-pulls the owner's document list after a cross-document tab link.
  refreshDocumentList: (ownerId: string) => void;
  confirm: ReturnType<typeof useConfirm>;
  toast: ReturnType<typeof useToast>;
  // The document is a spreadsheet, which holds only sheets (docs/specs/029-sheets/spreadsheet.md "The workbook shape"):
  // the canvas's tab actions say so and change nothing.
  spreadsheet?: boolean;
  // A JSON tab export's Plan items, added after its tab lands (usePlanTabImport).
  importPlanItems: (plan: ImportedPlanItems) => Promise<PlanTabImportResult>;
  // A tab renamed away from its default name: its Sheets still named that follow it (lib/tab-named-plan.ts).
  retitleSheets?: (sheetIds: readonly string[], from: string, to: string) => void;
  // A Sheet's title as it is now (a Sheet tab's follows the tab whatever it was).
  sheetTitle?: (sheetId: string) => string | undefined;
};

// What a canvas tab action in a spreadsheet says (docs/specs/029-sheets/spreadsheet.md "The workbook shape").
const ONLY_SHEETS = 'A spreadsheet holds only sheets.';

export function useTabActions(deps: TabActionsDeps) {
  const {
    tabs,
    activeId,
    documentList,
    ownerId,
    documentId,
    createTab,
    commit,
    commitTabs,
    markTabLoaded,
    isTabLoaded,
    setActiveId,
    setSelectedId,
    setEditingId,
    setFormatSourceId,
    setImportError,
    requestFit,
    refreshDocumentList,
    confirm,
    toast,
  } = deps;

  // Whether a canvas tab action is refused here: a spreadsheet holds only sheets, added from its sheet bar.
  const refusedInSpreadsheet = (action: string): boolean => {
    if (deps.spreadsheet !== true) return false;
    toast.error(ONLY_SHEETS);
    debugLog('[workbook] refused tab_kind_mixed', { action });
    return true;
  };

  // A tab outside the canvas joining the document: after the others, selected, with nothing of a canvas held. One
  // already here by that id (the room told this page of its own save) is not added twice.
  const landSurfaceTab = (tab: Tab) => {
    commitTabs((ts) => (ts.some((t) => t.id === tab.id) ? ts : [...ts, tab]));
    markTabLoaded(tab.id);
    setActiveId(tab.id);
    setSelectedId(null);
    setEditingId(null);
    setFormatSourceId(null);
  };

  // A PDF dropped or pasted on the canvas: a PDF tab joins, unselected, with a toast to open it.
  const addArrivedPdf = usePdfTabArrival({
    tabs,
    ownerId,
    documentId,
    shareCode: deps.shareCode ?? null,
    mayAddTabs: deps.canEditStructure,
    createTab,
    commitTabs,
    markTabLoaded,
    land: landSurfaceTab,
    toast,
  });

  // The add menu's choice (docs/specs/007-editor/editor-modes.md "+ adds a tab or a Plan tab"): a Tab in the active
  // tab's mode, so a Sketch tab's + makes a Sketch tab, or a Board, Sheet or Dashboard, a Plan start landing on that
  // choice (newTabOpening, plan-start-landing.ts).
  // A drawing tab of a text document tab (docs/specs/034-text-documents/objects.md "A drawing tab"): empty, named Drawing
  // N, in Structured mode (no opensIn), the text document tab's look; opened at once. `from`: a canvas's elements to
  // start from (From a LiveDoc document), copied under fresh ids. Its id, or null when this session may not add tabs.
  const addDrawingTab = (
    textDocumentTabId: string,
    from: readonly Element[] = [],
  ): string | null => {
    if (!deps.canEditStructure) return null;
    const source = tabs.find((t) => t.id === textDocumentTabId);
    const tab: Tab = remintTabElements({
      ...createTab(nextDrawingName(tabs, textDocumentTabId)),
      ...newTabSeed(source),
      drawingOf: textDocumentTabId,
      elements: from.map((el) => ({ ...el })),
    });
    commitTabs((ts) => [...ts, tab]);
    markTabLoaded(tab.id);
    debugLog('[tabs] drawing added', { tabId: tab.id, textDocumentTabId });
    setActiveId(tab.id);
    setSelectedId(null);
    setEditingId(null);
    setFormatSourceId(null);
    return tab.id;
  };

  // A drawing's own copy (docs/specs/034-text-documents/objects.md "One drawing, one picture"): a new drawing tab of the
  // text document tab, named as a new drawing is, the source's elements copied with fresh ids, after the source; not
  // opened. Its id, or null when this session may not add tabs or the source is not here and loaded.
  const copyDrawingTab = (sourceId: string, textDocumentTabId: string): string | null => {
    const source = tabs.find((t) => t.id === sourceId);
    if (!deps.canEditStructure || !source || !isTabLoaded(sourceId)) return null;
    const reminted = remintTabElements({
      ...source,
      elements: source.elements.map((el) => ({ ...el })),
    });
    const copy: Tab = {
      ...reminted,
      id: crypto.randomUUID(),
      name: nextDrawingName(tabs, textDocumentTabId),
      drawingOf: textDocumentTabId,
    };
    commitTabs((ts) => {
      const at = ts.findIndex((t) => t.id === sourceId);
      return at < 0 ? [...ts, copy] : [...ts.slice(0, at + 1), copy, ...ts.slice(at + 1)];
    });
    markTabLoaded(copy.id);
    debugLog('[tabs] drawing copied', { from: sourceId, to: copy.id, textDocumentTabId });
    return copy.id;
  };

  // Drawing tabs no picture names any more (objects.md "Deleting"): dropped in one change of the document's tabs.
  const removeDrawingTabs = (ids: readonly string[]) => {
    const gone = new Set(ids.filter((id) => tabs.some((t) => t.id === id && t.drawingOf)));
    if (!deps.canEditStructure || gone.size === 0) return;
    commitTabs((ts) => ts.filter((t) => !gone.has(t.id)));
    debugLog('[tabs] drawing tabs removed', { count: gone.size });
  };

  const addTab = (choice: AddTabChoice = 'tab') => {
    // A session that cannot change the document's tabs adds none, whichever row asked.
    if (!deps.canEditStructure) return;
    if (refusedInSpreadsheet('add')) return;
    // A text document tab (docs/specs/006-document/kinds-outside-the-canvas.md "The tab strip"): born ODF, its writing
    // held by the room, never by the tab; it opens on its own surface.
    // Its row is stored before it lands: its surface reads the tab's state at once, which the room holds only for a
    // tab it knows. A document still being made stores it with the rest.
    if (choice === 'text-document') {
      const tab = newTextDocumentTab(createTab(TEXT_DOCUMENT_TAB_NAME).id, TEXT_DOCUMENT_TAB_NAME);
      noteTextDocumentMade(tab.id);
      const land = () => {
        landSurfaceTab(tab);
        track('Tab', 'Created', 'TextDocument');
        debugLog('[tabs] added', { tabId: tab.id, choice });
      };
      if (!documentId) {
        land();
        return;
      }
      void apiSaveTab(ownerId, documentId, tab, deps.shareCode ?? null).then(
        land,
        (error: unknown) => {
          console.warn('[tabs] text document tab not stored', {
            tabId: tab.id,
            error: String(error),
          });
          toast.error(TEXT_DOCUMENT_TAB_NOT_STORED);
        },
      );
      return;
    }
    // A PDF from a file (docs/specs/035-pdf-documents/pdf-document.md "A PDF tab from a file"): chosen, stored and
    // only then a tab here, so it lands once its file and its row are LiveDoc's.
    if (choice === 'pdf') {
      if (!documentId) return;
      void addPdfTabFromChooser({
        ownerId,
        documentId,
        shareCode: deps.shareCode ?? null,
        tabId: createTab('').id,
        toast,
        land: landSurfaceTab,
      });
      return;
    }
    // The new tab takes the active tab's look (newTabSeed); its mode is newTabOpening's.
    // Skips the look when the active tab can't be resolved (mid-mount, or removed in another
    // window), falling back to brand defaults the same way Tab 1 does.
    const source = tabs.find((t) => t.id === activeId);
    const seed = newTabSeed(source);
    // A new tab opens on its own start (Start Diagramming, Start Sketching, Start Planning...) (newTabOpening).
    const opening = newTabOpening(source, choice);
    const tab: Tab = {
      ...createTab(defaultTabName(tabs.length + 1)),
      ...seed,
      ...(opening.opensIn ? { opensIn: opening.opensIn } : {}),
    };
    if (choice !== 'tab') setPlanStartLanding(tab.id, PLAN_START_LANDING[choice]);
    commitTabs((ts) => [...ts, tab]);
    markTabLoaded(tab.id);
    if (choice === 'tab') track('Tab', 'Created');
    else track('Tab', 'Created', ADD_TAB_EVENT[choice]);
    debugLog('[tabs] added', { tabId: tab.id, choice, opensIn: tab.opensIn ?? 'diagram' });
    setActiveId(tab.id);
    setSelectedId(null);
    setEditingId(null);
    setFormatSourceId(null);
  };

  // Import (id re-mint, content replace, JSON / Markdown / Mermaid parsing)
  // lives in useTabImport; remintTabElements is shared with the
  // Duplicate below.
  const { importIntoActiveTab, importTextIntoActiveTab, replaceActiveTabContent } = useTabImport({
    tabs,
    createTab,
    markTabLoaded,
    ownerId,
    documentId,
    activeId,
    commitTabs,
    setSelectedId,
    setEditingId,
    setFormatSourceId,
    setImportError,
    requestFit,
    // Declared below; called only once an import runs, after this render has defined it.
    importScene: (scene, onProgress) => importSceneIntoActiveTab(scene, onProgress),
    importPlanItems: deps.importPlanItems,
  });
  // Board scenes from other tools (docs/specs/020-import-export/board-scene.md): replace the
  // active tab, or open each board as a new whiteboard tab.
  const { importSceneIntoActiveTab, importScenesAsNewDocuments } = useBoardSceneImport({
    tabs,
    activeId,
    drawMode: deps.editorMode === 'draw',
    ownerId,
    documentId,
    replaceActiveTabContent,
    onDocumentsCreated: () => refreshDocumentList(ownerId),
  });

  const toggleActiveTabLock = () => {
    const target = tabs.find((t) => t.id === activeId);
    if (!target) return;
    const next = !target.locked;
    commitTabs((ts) => ts.map((t) => (t.id === activeId ? { ...t, locked: next } : t)));
    track('Tab', next ? 'Locked' : 'Unlocked');
    if (next) {
      // Drop any in-progress UI state that would be useless on a
      // newly-locked tab.
      setSelectedId(null);
      setEditingId(null);
      setFormatSourceId(null);
    }
  };

  const renameTab = (id: string, name: string) => {
    const previous = tabs.find((t) => t.id === id)?.name ?? '';
    // Capped here rather than at each input, so every route in (the tab
    // pill's inline rename, the command palette, an import) lands under the
    // same limit (docs/specs/006-document/name-length.md).
    const trimmed = truncateName(name);
    if (trimmed === previous.trim()) return;
    // Its boards and Sheets still named after its default name follow it (docs/specs/026-plan/plan-board.md
    // "The board set-up"): the boards in the same commit, so one undo takes both back. A Board or Sheet tab and its
    // board or Sheet are one thing (docs/specs/026-plan/plan-tabs.md): theirs follow it whatever they were called.
    const target = tabs.find((t) => t.id === id);
    const kindTab = target?.kind === 'board' || target?.kind === 'sheet';
    commitTabs((ts) =>
      ts.map((t) =>
        t.id === id
          ? {
              // A Form tab's form takes the name as its heading (docs/specs/030-forms/forms.md "The Form tab").
              ...withFormHeading(t, trimmed),
              name: trimmed,
              elements:
                planTitledWithTab(t, trimmed) ??
                boardsRenamedWithTab(t.elements, previous, trimmed),
            }
          : t,
      ),
    );
    const sheetIds = sheetIdsOn(target?.elements ?? []);
    if (kindTab) {
      for (const sheetId of sheetIds) {
        const now = deps.sheetTitle?.(sheetId);
        if (now !== undefined) deps.retitleSheets?.([sheetId], now, trimmed);
      }
    } else if (isDefaultTabName(previous) && sheetIds.length > 0) {
      deps.retitleSheets?.(sheetIds, previous.trim(), trimmed);
    }
    track('Tab', 'Renamed');
  };

  // A text document tab's format, as a conversion leaves it (docs/specs/034-text-documents/standard-mapping.md
  // "Conversion"): the writing is converted first, by the surface; this names the tab's new format, a tab edit as a
  // rename is.
  const setTextDocumentFormat = (id: string, format: TextDocumentFormat) => {
    commitTabs((ts) => ts.map((t) => (t.id === id && t.format !== format ? { ...t, format } : t)));
  };

  // Share the active tab into another of the user's documents (docs/specs/006-document/tab-document-many-to-many.md):
  // POST /api/documents/<target>/tabs/<tabId>/link with this document as `from`. The target then holds the same
  // tab, and an edit to it in either document reaches the other.
  const linkActiveTabTo = async (targetDocumentId: string) => {
    if (refusedInSpreadsheet('copy-to')) return;
    const source = tabs.find((t) => t.id === activeId);
    if (!source || !documentId) return;
    const target =
      toastName(documentList.find((d) => d.id === targetDocumentId)?.name) ?? 'that document';
    try {
      await apiLinkTab(ownerId, targetDocumentId, source.id, documentId);
      toast.success(`${toastName(source.name) ?? 'Tab'} added to ${target}`);
      track('Tab', 'Linked');
    } catch {
      // Previously swallowed silently: the user clicked a destination
      // and nothing visible happened. The toast surfaces the failure
      // without forcing a modal; refresh still runs so the source
      // document's local state remains consistent with what landed.
      // Two names fill the line, so the try-again is left to the reader.
      toast.error(`Could not add ${toastName(source.name) ?? 'the tab'} to ${target}.`);
    }
    refreshDocumentList(ownerId);
  };

  const duplicateTab = (id: string) => {
    if (refusedInSpreadsheet('duplicate')) return;
    const src = tabs.find((t) => t.id === id);
    if (!src) return;
    // A still-loading source is an empty placeholder — copying it (and
    // marking the copy loaded below) would persist a permanently empty
    // tab. The lazy fetch resolves in well under a second; asking the
    // user to retry beats silently duplicating nothing.
    if (!isTabLoaded(id)) {
      toast.error('That tab is still loading. Try again in a moment.');
      return;
    }
    // Re-mint ids (arrow endpoints remapped): element ids must be
    // unique per DOCUMENT, not just per tab — verbatim copies made a
    // peer's selection of the original render (and lock, docs/specs/007-editor/live-app.md) on
    // the copy too, since remote selections resolve by element id. A Dashboard's slots follow the new ids.
    const reminted = remintTabElements({ ...src, elements: src.elements.map((el) => ({ ...el })) });
    // Capped like every name the editor makes (docs/specs/006-document/name-length.md): a full-length name's copy
    // runs past it.
    const name = truncateName(`${src.name} copy`);
    // A Board or Visualisation tab and its board or chart share one name (docs/specs/026-plan/plan-tabs.md "Names"):
    // the copy's are titled as the copy is, so neither takes the original's name back later.
    const copy: Tab = {
      // A copied Form tab is never published (its link lives on the server) and is headed as the copy is named.
      ...withFormHeading(reminted, name),
      elements: planTitledWithTab(reminted, name) ?? reminted.elements,
      id: crypto.randomUUID(),
      name,
    };
    const srcIndex = tabs.findIndex((t) => t.id === id);
    commitTabs((ts) => {
      const next = [...ts];
      next.splice(srcIndex + 1, 0, copy);
      return next;
    });
    markTabLoaded(copy.id);
    setActiveId(copy.id);
    setSelectedId(null);
    setEditingId(null);
    track('Tab', 'Duplicated');
  };

  // Asks nothing: one commit, so undo brings the tab back (the tab menu asks first only when deleting does what an
  // undo cannot take back, deleteTabWarning). A document's last tab never comes here: the menu's Delete sends it to the
  // document delete instead (tabDeletion, docs/specs/006-document/document-structure.md "The last tab"), so the
  // guards here are belt-and-suspenders.
  const deleteTab = (id: string) => {
    // A text document's drawing tabs never count, and go with it (docs/specs/034-text-documents/objects.md
    // "Never counted", "Deleting").
    const listed = listedTabs(tabs);
    const idx = listed.findIndex((t) => t.id === id);
    // A drawing tab goes whatever else the document holds; a listed tab never as the document's last.
    if (idx < 0 ? !tabs.some((t) => t.id === id) : listed.length <= 1) return;
    const gone = new Set([id, ...drawingTabIdsOf(tabs, id)]);
    // A locked tab is protected: its elements can't be deleted, so the
    // tab that holds them can't be deleted out from under them either.
    // Unlock it first. (The TabBar also gates the Delete row on this.)
    if (tabs.find((t) => t.id === id)?.locked === true) return;
    track('Tab', 'Deleted');
    // Drop the tab AND strip any links on remaining elements that point to
    // it, so we don't leave dangling cross-tab references. Bundled into one
    // commit so undo restores both.
    commitTabs((ts) =>
      ts
        .filter((t) => !gone.has(t.id))
        .map((t) => ({
          ...t,
          elements: t.elements.map((el) => {
            if (!el.link) return el;
            // Tab-level deletion only cleans up links pointing AT the
            // gone tab. Document + url links target somewhere else
            // entirely, so they survive; only tab / element links carry
            // a tabId to check.
            if (el.link.kind !== 'tab' && el.link.kind !== 'element') return el;
            if (!gone.has(el.link.tabId)) return el;
            const { link: _drop, ...rest } = el;
            return rest;
          }),
        })),
    );
    if (gone.has(activeId)) {
      // A drawing tab hands back to its text document tab; a listed tab to its neighbour.
      const fallback =
        idx < 0 ? listedTabIdFor(tabs, id) : (listed[idx + 1] ?? listed[idx - 1])?.id;
      if (fallback) setActiveId(fallback);
    }
    setSelectedId(null);
    setEditingId(null);
  };

  const reorderTabs = (sourceId: string, targetId: string, placeBefore = true) => {
    if (sourceId === targetId) return;
    const srcIdx0 = tabs.findIndex((t) => t.id === sourceId);
    const tgtIdx0 = tabs.findIndex((t) => t.id === targetId);
    if (srcIdx0 < 0 || tgtIdx0 < 0) return;
    // A drag ADOPTS the drop target's folder membership (docs/specs/006-document/tab-folders.md): dropping
    // a tab among a folder's pills joins that folder, dropping it among
    // loose tabs makes it loose, and dropping onto the folder chip (which
    // targets the run's first member) joins too. So one drag both reorders
    // AND moves the tab in / out of a folder. (Closure values drive the
    // telemetry below; the mutation itself recomputes from
    // live state inside the commit.)
    const srcFolder = tabFolderName(tabs[srcIdx0]!);
    const targetFolder = tabFolderName(tabs[tgtIdx0]!);
    commitTabs((ts) => {
      const sIdx = ts.findIndex((t) => t.id === sourceId);
      const tIdx = ts.findIndex((t) => t.id === targetId);
      if (sIdx < 0 || tIdx < 0) return ts;
      const folder = tabFolderName(ts[tIdx]!);
      const next = [...ts];
      const [moved] = next.splice(sIdx, 1);
      // Recompute the target's index AFTER removing the source (removing an
      // earlier source shifts the target left by one), then land before or
      // after it per `placeBefore`. This makes the drop deterministic: the
      // caret the user saw is exactly where the tab goes, regardless of drag
      // direction.
      const insertBase = next.findIndex((t) => t.id === targetId);
      const insertIdx = placeBefore ? insertBase : insertBase + 1;
      next.splice(insertIdx, 0, { ...moved!, folder: folder ?? undefined });
      // Re-normalize so every folder stays one contiguous run (docs/specs/006-document/tab-folders.md).
      return normalizeFolderOrder(next);
    });
    // A drag that crosses a folder boundary reports the membership change, not
    // the reorder that came with it — and reports it through the same module the
    // ellipsis menu uses, so the two controls can't drift again. (Leaving a
    // folder by drag used to count as `Tab·Reordered` while the menu counted it
    // as `Tab·Removed`, which made "how do people manage tab folders?"
    // unanswerable from the numbers.)
    if (srcFolder !== targetFolder) {
      trackTabFolderTransition(srcFolder, targetFolder);
    } else {
      track('Tab', 'Reordered');
    }
  };

  const clearTabContent = async () => {
    // Wiping a whole tab is a big, easy-to-misfire action, so gate it on
    // the branded confirm dialog (same as deleting a tab) rather than
    // clearing the instant the menu item is clicked. It IS undoable
    // (one commit), which the message notes.
    const ok = await confirm({
      title: 'Reset This Canvas?',
      message: 'Every element on this tab is removed. Undo (Cmd/Ctrl-Z) brings it back.',
      confirmLabel: 'Reset canvas',
    });
    if (!ok) return;
    commit(() => []);
    setSelectedId(null);
    setEditingId(null);
    track('Tab', 'Cleared');
  };

  // An import replaces the active tab's canvas, which a sheet tab has none of: the dialog shows why.
  const guardedImport =
    <A extends unknown[]>(run: (...args: A) => Promise<ImportOutcome>) =>
    (...args: A): Promise<ImportOutcome> => {
      if (deps.spreadsheet !== true) return run(...args);
      debugLog('[workbook] refused tab_kind_mixed', { action: 'import' });
      return Promise.resolve({ status: 'error', error: ONLY_SHEETS });
    };

  return {
    addTab,
    addArrivedPdf,
    addDrawingTab,
    copyDrawingTab,
    removeDrawingTabs,
    importIntoActiveTab: guardedImport(importIntoActiveTab),
    importTextIntoActiveTab: guardedImport(importTextIntoActiveTab),
    importSceneIntoActiveTab,
    importScenesAsNewDocuments,
    toggleActiveTabLock,
    renameTab,
    setTextDocumentFormat,
    linkActiveTabTo,
    duplicateTab,
    deleteTab,
    reorderTabs,
    clearTabContent,
  };
}
