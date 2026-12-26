// Element link picker + link actions, lifted out of editor-page.tsx.
// Bundles the picker's open/anchor state with the handlers that
// read or write an element's `link` field:
//
// - `linkPickerOpenForId`: which element's link picker is open (null =
//   closed). Drives the <LinkPickerDialog> gate in the page. The dialog
//   is a centred modal (styled like import/export), so no DOM anchoring
//   is needed any more.
// - `applyElementLink`: write a chosen link (tab / document / element /
//   url) onto the current selection, or remove it when passed null.
//   History-committed.
// - `fetchLinkPreview`: a link card's preview, asked for on the card.
// - `followLink`: navigate — switch tab for tab/element links, full
//   page-load to another document, or open an external URL in a new tab.

import { useState } from 'react';
import { listedTabIdFor, type Element, type ElementLink, type Tab } from '@livedoc/document';
import { apiUnfurl } from '@/lib/api-client';
import { isOfflineId } from '@/lib/offline/offline-ids';
import { isSafeFollowUrl } from '@livedoc/document';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';

type ElementLinksDeps = {
  // The document open; null until it is known.
  documentId: string | null;
  // The active selection resolved to ids. The link writers no-op on an
  // empty selection.
  currentSelectionIds: () => Set<string>;
  // History-aware element mutator (snapshots + emits the log).
  commit: (mapElements: (els: Element[]) => Element[]) => void;
  // Open tabs — followLink only switches to a tab that still exists.
  tabs: Tab[];
  setActiveId: (id: string) => void;
  setSelectedId: (id: string | null) => void;
  setEditingId: (id: string | null) => void;
  setFormatSourceId: (id: string | null) => void;
  // Full page-load navigation to another document (for document links).
  openDocument: (id: string) => void;
};

// Whether setting a link may send its address to the server by itself: not from a document in This Browser, whose promise
// is that nothing leaves it unasked (docs/specs/006-document/offline-mode.md), and an address can be a secret of its own.
async function mayAskServer(documentId: string | null): Promise<boolean> {
  if (documentId === null) return false;
  try {
    return !(await isOfflineId(documentId));
  } catch (error) {
    debugLog('[link-card] preview-unasked', String(error));
    return false;
  }
}

export function useElementLinks(deps: ElementLinksDeps) {
  const {
    documentId,
    currentSelectionIds,
    commit,
    tabs,
    setActiveId,
    setSelectedId,
    setEditingId,
    setFormatSourceId,
    openDocument,
  } = deps;

  // Link picker state. Lives at the page level (rather than inside
  // SelectionPopover, where the toolbar button used to host it) so the
  // right-click context menu can open it without reaching across
  // components. Holds the element id whose link is being edited.
  const [linkPickerOpenForId, setLinkPickerOpenForId] = useState<string | null>(null);
  // Which tab the link modal should open on (webpage / tab / document), set by
  // the context menu's split Link entries. null = let the dialog pick its own
  // default (the existing link's kind, else webpage).
  const [linkPickerInitialMode, setLinkPickerInitialMode] = useState<
    'url' | 'tab' | 'document' | null
  >(null);
  // Open the link picker for an element, optionally pre-selecting a mode.
  const openLinkPicker = (elementId: string, mode?: 'url' | 'tab' | 'document') => {
    setLinkPickerInitialMode(mode ?? null);
    setLinkPickerOpenForId(elementId);
  };

  // Apply a chosen link to the current selection, or remove it when
  // null. One entry point for every kind (tab / document / element /
  // url), history-committed. Multi-selection links them all the same.
  const applyElementLink = (link: ElementLink | null) => {
    const ids = currentSelectionIds();
    if (ids.size === 0) return;
    commit((els) =>
      els.map((el) => {
        if (!ids.has(el.id)) return el;
        if (link === null) {
          const { link: _drop, ...rest } = el;
          return rest;
        }
        return { ...el, link };
      }),
    );
    // Only a link card draws a preview, so a URL linked from any other element is never sent.
    const cards = cardsAmong(ids);
    if (link?.kind === 'url' && cards.length > 0)
      void mayAskServer(documentId).then((may) => {
        if (may) unfurl(ids, link.url);
      });
  };

  const cardsAmong = (ids: Set<string>) =>
    tabs.flatMap((t) => t.elements.filter((el) => ids.has(el.id) && el.type === 'link-card'));

  // Link-card unfurl (docs/specs/009-elements/link-cards.md): the server fetches the page's preview ONCE, for the
  // person who set the URL or asked, and it is cached on the element; peers get it via the normal tab sync. Fails
  // soft: the card shows the bare URL.
  const unfurl = (ids: Set<string>, url: string) => {
    void apiUnfurl(url).then((meta) => {
      if (!meta) return;
      commit((els) =>
        els.map((el) =>
          ids.has(el.id) &&
          el.type === 'link-card' &&
          el.link?.kind === 'url' &&
          el.link.url === url
            ? // Key the cached meta to the REQUESTED url (the one on the
              // element's link), not the server's final post-redirect url —
              // otherwise a redirect (trailing slash / https / www, which is
              // most URLs) makes meta.url !== link.url and LinkCardView
              // discards the preview, so the card looks like it lost its link.
              // Cache ONLY the rendered fields — the unfurl response
              // also carries siteName/description the card never draws,
              // and spreading them here persisted them into every document.
              {
                ...el,
                meta: { url, title: meta.title, image: meta.image, favicon: meta.favicon },
              }
            : el,
        ),
      );
      track('Element', 'Changed', 'LinkUnfurled');
    });
  };

  // Fetch Preview, chosen on the card itself: the person sends the address on purpose, wherever the document lives.
  const fetchLinkPreview = (elementId: string) => {
    const ids = new Set([elementId]);
    const [card] = cardsAmong(ids);
    if (card?.link?.kind === 'url') unfurl(ids, card.link.url);
  };

  const followLink = (link: ElementLink) => {
    if (link.kind === 'tab' || link.kind === 'element') {
      // A drawing tab's link opens its text document tab (docs/specs/034-text-documents/objects.md "A drawing tab").
      const opens = listedTabIdFor(tabs, link.tabId);
      if (!opens) return;
      setActiveId(opens);
      setSelectedId(null);
      setEditingId(null);
      setFormatSourceId(null);
      return;
    }
    if (link.kind === 'document') {
      // Navigate to a different document entirely. Same shape as
      // openDocument (which does a full-page load), so saves +
      // realtime room handoff land through the normal hydration
      // path on the destination route.
      openDocument(link.documentId);
      return;
    }
    if (link.kind === 'url') {
      // Only open http/https/mailto: a stored `javascript:` / `data:` URL would
      // otherwise execute in our origin via window.open (noopener doesn't stop
      // it). normaliseUrl gates this at store time too; this is defence-in-depth
      // for older data. See lib/url-safety.ts.
      if (!isSafeFollowUrl(link.url)) return;
      // External address: new tab, noopener so the opened page can't
      // reach back into this one via window.opener.
      window.open(link.url, '_blank', 'noopener,noreferrer');
    }
  };

  return {
    linkPickerOpenForId,
    setLinkPickerOpenForId,
    linkPickerInitialMode,
    openLinkPicker,
    applyElementLink,
    fetchLinkPreview,
    followLink,
  };
}
