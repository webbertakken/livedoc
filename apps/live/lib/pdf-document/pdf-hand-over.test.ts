// @vitest-environment jsdom
// docs/specs/035-pdf-documents/performance.md "The first pages", "Nothing moves": the first pages lie over the workspace
// until every page in view is drawn in it, follow its pages under a notice bar, and go at once as the person acts or
// the workspace shows something else, and at the latest after PDF_HAND_OVER_MAX_MS.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PDF_HAND_OVER_MAX_MS, watchPdfHandOver, workspacePagesIn } from './pdf-hand-over';

type Box = { top: number; bottom: number };
const at = (element: HTMLElement, { top, bottom }: Box) => {
  element.getBoundingClientRect = () => ({ top, bottom }) as DOMRect;
  return element;
};
/** What a change of the page is told by: after the microtask the browser tells it in. */
const told = async () => {
  await Promise.resolve();
  await Promise.resolve();
};

let root: HTMLElement;
let row: HTMLElement;
let done: ReturnType<typeof vi.fn<(by: string) => void>>;
let stop: () => void;

beforeEach(() => {
  vi.useFakeTimers();
  root = at(document.createElement('div'), { top: 100, bottom: 900 });
  row = document.createElement('div');
  root.append(row);
  document.body.append(root);
  done = vi.fn();
  stop = watchPdfHandOver(root, row, done);
});
afterEach(() => {
  stop();
  root.remove();
  vi.useRealTimers();
});

/** The workspace mounted, saying where it is. */
function workspace(state: string) {
  const surface = document.createElement('div');
  surface.dataset.pdfSurface = state;
  root.prepend(surface);
  return surface;
}

/** Its pages laid out from `top`, each page a box: drawn once told. */
function pagesOf(surface: HTMLElement, top: number, boxes: readonly Box[]) {
  const pages = at(document.createElement('div'), { top, bottom: 900 });
  pages.dataset.pdfPages = String(boxes.length);
  const each = boxes.map((box) => {
    const page = at(document.createElement('div'), box);
    page.dataset.pdfPageDrawn = 'false';
    pages.append(page);
    return page;
  });
  surface.append(pages);
  return each;
}

describe('the first pages giving way', () => {
  it('stay while the workspace opens, and go once every page in view is drawn in it', async () => {
    const surface = workspace('opening');
    await told();
    surface.dataset.pdfSurface = 'ready';
    const [first, second, below] = pagesOf(surface, 200, [
      { top: 220, bottom: 600 },
      { top: 620, bottom: 1000 },
      { top: 1020, bottom: 1400 },
    ]);
    await told();
    second!.dataset.pdfPageDrawn = 'true';
    await told();
    expect(done).not.toHaveBeenCalled();

    first!.dataset.pdfPageDrawn = 'true';
    await told();

    expect(done).toHaveBeenCalledExactlyOnceWith('drawn');
    expect(below!.dataset.pdfPageDrawn).toBe('false');
  });

  it('go once a page in view says it cannot be drawn', async () => {
    const [page] = pagesOf(workspace('ready'), 100, [{ top: 120, bottom: 600 }]);
    await told();
    expect(done).not.toHaveBeenCalled();
    const refused = document.createElement('div');
    refused.dataset.pdfPageRefused = '';
    page!.append(refused);
    await told();

    expect(done).toHaveBeenCalledExactlyOnceWith('drawn');
  });

  it('stay while the workspace has laid out its pages and drawn none', async () => {
    pagesOf(workspace('ready'), 100, []);
    await told();

    expect(done).not.toHaveBeenCalled();
  });

  it('move to where the workspace’s pages start, as under a notice bar', async () => {
    pagesOf(workspace('ready'), 240, [{ top: 260, bottom: 600 }]);
    await told();

    expect(row.style.position).toBe('absolute');
    expect(row.style.inset).toBe('140px 0px 0px');
  });

  it('stay where they are when the workspace’s pages start there too', async () => {
    pagesOf(workspace('ready'), 100, [{ top: 120, bottom: 600 }]);
    await told();

    expect(row.style.position).toBe('');
  });

  it.each(['locked', 'refused:pdf_damaged', 'gone', 'failed'])(
    'go at once where the workspace shows %s',
    async (state) => {
      workspace(state);
      await told();

      expect(done).toHaveBeenCalledExactlyOnceWith('state');
    },
  );

  it.each(['pointerdown', 'wheel', 'keydown'])('go at once on a %s', async (act) => {
    const surface = workspace('ready');
    surface.dispatchEvent(new Event(act, { bubbles: true }));
    surface.dispatchEvent(new Event(act, { bubbles: true }));

    expect(done).toHaveBeenCalledExactlyOnceWith('act');
  });

  it('go at the latest once the wait is over', () => {
    workspace('opening');
    vi.advanceTimersByTime(PDF_HAND_OVER_MAX_MS - 1);
    expect(done).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);

    expect(done).toHaveBeenCalledExactlyOnceWith('wait');
  });

  it('are no longer watched once the surface is gone', async () => {
    stop();
    workspace('failed');
    await told();
    vi.advanceTimersByTime(PDF_HAND_OVER_MAX_MS);

    expect(done).not.toHaveBeenCalled();
  });
});

describe('the workspace’s pages', () => {
  it('are found once laid out', () => {
    expect(workspacePagesIn(root)).toBeNull();
    pagesOf(workspace('ready'), 100, []);

    expect(workspacePagesIn(root)?.dataset.pdfPages).toBe('0');
  });
});
