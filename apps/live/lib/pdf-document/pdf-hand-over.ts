// The first pages giving way to the workspace that mounted under them (docs/specs/035-pdf-documents/performance.md "The
// first pages"): they lie where the workspace lays its pages, following a notice bar that takes a line above them, and
// go once every page in view is drawn there, at once where the workspace shows something other than pages or the
// person acts, and in any case after PDF_HAND_OVER_MAX_MS. Reads the workspace as it says itself on the page.

/** The longest the first pages lie over the workspace: past the slowest page's drawing. Safe range: 5 to 30 s. */
export const PDF_HAND_OVER_MAX_MS = 10_000;

/** Why the first pages went: the pages drawn under them, another state shown, the person acting, or the wait over. */
export type PdfHandOverBy = 'drawn' | 'state' | 'act' | 'wait';

const SURFACE = '[data-pdf-surface]';
const PAGES = '[data-pdf-pages]';
const PAGE = '[data-pdf-page-drawn]';
/** What a page that cannot be drawn says in its frame. */
const REFUSED = '[data-pdf-page-refused]';
/** The surface's states with pages, or with pages to come. */
const PAGES_STATES: readonly (string | undefined)[] = ['opening', 'ready'];
/** What a person does on the surface that the first pages must never lie over. */
const ACTS = ['pointerdown', 'wheel', 'keydown'] as const;

/** The workspace's pages in `root`; null until it has laid them out. */
export const workspacePagesIn = (root: HTMLElement): HTMLElement | null =>
  root.querySelector<HTMLElement>(`${SURFACE} ${PAGES}`);

// Every page any part of which is in view is on its canvas, or says it cannot be drawn.
function pagesInViewDrawn(pages: HTMLElement): boolean {
  const view = pages.getBoundingClientRect();
  const shown = [...pages.querySelectorAll<HTMLElement>(PAGE)].filter((page) => {
    const box = page.getBoundingClientRect();
    return box.bottom >= view.top && box.top <= view.bottom;
  });
  const settled = (page: HTMLElement) =>
    page.dataset.pdfPageDrawn === 'true' || page.querySelector(REFUSED) !== null;
  return shown.length > 0 && shown.every(settled);
}

/**
 * Watches the workspace mounted in `root` and calls `done` once; answers what stops watching. `row`: the first pages'
 * line of pages, moved to where the workspace's start.
 */
export function watchPdfHandOver(
  root: HTMLElement,
  row: HTMLElement,
  done: (by: PdfHandOverBy) => void,
): () => void {
  const finish = (by: PdfHandOverBy) => {
    stop();
    done(by);
  };
  const look = () => {
    const surface = root.querySelector<HTMLElement>(SURFACE);
    if (!surface) return;
    if (!PAGES_STATES.includes(surface.dataset.pdfSurface)) return finish('state');
    const pages = workspacePagesIn(root);
    if (!pages) return;
    const top = pages.getBoundingClientRect().top - root.getBoundingClientRect().top;
    if (Math.abs(top - row.offsetTop) >= 1)
      Object.assign(row.style, { position: 'absolute', inset: `${top}px 0 0 0` });
    if (pagesInViewDrawn(pages)) finish('drawn');
  };
  const acted = () => finish('act');
  const watcher = new MutationObserver(look);
  const cap = setTimeout(() => finish('wait'), PDF_HAND_OVER_MAX_MS);
  const stop = () => {
    watcher.disconnect();
    clearTimeout(cap);
    for (const act of ACTS) root.removeEventListener(act, acted, true);
  };
  watcher.observe(root, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['data-pdf-surface', 'data-pdf-page-drawn'],
  });
  for (const act of ACTS) root.addEventListener(act, acted, { capture: true, passive: true });
  look();
  return stop;
}
