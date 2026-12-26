import { describe, expect, it, vi } from 'vitest';
import { PDF_ENGINE_PROGRESS_MS } from '../limits';
import { PagesRead } from './pages-read';

// opening.md "Limits".
describe('PagesRead', () => {
  it('says it goes on only once in a while, and only as a page is done', () => {
    const log = vi.fn();
    let now = 0;
    const read = new PagesRead(log, 'hidden', () => now);

    read.next();
    now = PDF_ENGINE_PROGRESS_MS;
    expect(log).not.toHaveBeenCalled();
    read.next();
    read.next();

    expect(log.mock.calls).toEqual([['[pdf] still-working work=hidden pages=2']]);
  });
});
