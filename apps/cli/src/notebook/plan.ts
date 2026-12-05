// What `notebook import` does to a document a notebook made before (docs/specs/020-import-export/remarkable-import.md
// "Importing again"): nothing when the notebook is unchanged; a refusal naming the tabs edited in LiveDoc since; else a
// step per page. Pure: the command reads the api and writes the steps.

import type { NotebookOrigin } from '@livedoc/api-schema';
import type { RmLandedPage, RmPageTab } from '@livedoc/remarkable';

/** A tab of the document as it is now, with the fingerprint of its elements. */
export type CurrentTab = { id: string; name: string; rev: number; fingerprint: string };

export type ImportStep =
  // The page's tab takes the new landing; `baseRev` null replaces whatever it holds (`--replace-edited`); `rename` its
  // default name when the page moved.
  | {
      kind: 'replace';
      pageId: string;
      tabId: string;
      name: string;
      baseRev: number | null;
      rename: string | null;
      tab: RmPageTab;
    }
  // A page new to the notebook, or whose tab is gone: a tab made for it.
  | { kind: 'create'; pageId: string; tabId: string; name: string; tab: RmPageTab }
  // A page that could not be read this time: its tab is left as it is.
  | { kind: 'keep'; pageId: string; tabId: string; name: string; rev: number }
  // A page gone from the notebook: its tab removed.
  | { kind: 'remove'; pageId: string; tabId: string; name: string };

export type ImportPlan =
  | { kind: 'unchanged' }
  | { kind: 'edited'; tabs: { tabId: string; name: string }[] }
  | { kind: 'replace'; steps: ImportStep[] };

// A tab the person edited: its revision moved and its elements are not the ones the import left. A save that changed
// no element moves the revision and is no edit; a page recorded without a fingerprint has only its revision to go by.
function isEdited(page: NotebookOrigin['pages'][number], now: CurrentTab): boolean {
  if (now.rev <= page.rev) return false;
  return page.fingerprint === null || page.fingerprint !== now.fingerprint;
}

// A tab still named as the import named it, so it may follow its page's number.
const DEFAULT_NAME = /^Page \d+$/;

export function planNotebookReplace(o: {
  pages: readonly RmLandedPage[];
  modifiedAt: number;
  origin: NotebookOrigin;
  current: readonly CurrentTab[];
  replaceEdited: boolean;
  newId: () => string;
}): ImportPlan {
  if (o.modifiedAt === o.origin.modifiedAt) return { kind: 'unchanged' };
  const current = new Map(o.current.map((t) => [t.id, t]));
  const edited = o.origin.pages.flatMap((p) => {
    const now = current.get(p.tabId);
    if (now && !isEdited(p, now)) return [];
    return [{ tabId: p.tabId, name: now?.name ?? `${p.tabId} (removed)` }];
  });
  if (edited.length > 0 && !o.replaceEdited) return { kind: 'edited', tabs: edited };
  const byPage = new Map(o.origin.pages.map((p) => [p.pageId, p]));
  const steps: ImportStep[] = [];
  for (const page of o.pages) {
    const was = byPage.get(page.pageId);
    const now = was ? current.get(was.tabId) : undefined;
    if (!page.ok) {
      if (was && now)
        steps.push({
          kind: 'keep',
          pageId: page.pageId,
          tabId: now.id,
          name: now.name,
          rev: now.rev,
        });
      continue;
    }
    if (!was || !now) {
      steps.push({
        kind: 'create',
        pageId: page.pageId,
        tabId: o.newId(),
        name: page.tab.name,
        tab: page.tab,
      });
      continue;
    }
    const rename = DEFAULT_NAME.test(now.name) && now.name !== page.tab.name ? page.tab.name : null;
    steps.push({
      kind: 'replace',
      pageId: page.pageId,
      tabId: now.id,
      name: rename ?? now.name,
      baseRev: o.replaceEdited ? null : now.rev,
      rename,
      tab: page.tab,
    });
  }
  const kept = new Set(o.pages.map((p) => p.pageId));
  for (const was of o.origin.pages) {
    const now = current.get(was.tabId);
    if (!kept.has(was.pageId) && now)
      steps.push({ kind: 'remove', pageId: was.pageId, tabId: now.id, name: now.name });
  }
  return { kind: 'replace', steps };
}
