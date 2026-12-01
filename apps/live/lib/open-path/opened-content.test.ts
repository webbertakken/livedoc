import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  afterOpenedContent,
  noteOpenedContentDrawn,
  OPENED_CONTENT_MAX_WAIT_MS,
  resetOpenedContentForTests,
} from './opened-content';

afterEach(() => {
  resetOpenedContentForTests();
  vi.useRealTimers();
});

describe('the opened content', () => {
  it('runs what waits once the content is drawn, once', () => {
    const run = vi.fn();
    afterOpenedContent(run);
    expect(run).not.toHaveBeenCalled();

    noteOpenedContentDrawn('spreadsheet');
    noteOpenedContentDrawn('canvas');

    expect(run).toHaveBeenCalledOnce();
  });

  it('runs at once when the content is already drawn', () => {
    noteOpenedContentDrawn('pdf');
    const run = vi.fn();
    afterOpenedContent(run);
    expect(run).toHaveBeenCalledOnce();
  });

  it('runs after its longest wait when nothing says it is drawn, and never once cancelled', () => {
    vi.useFakeTimers();
    const run = vi.fn();
    const cancelled = vi.fn();
    afterOpenedContent(run);
    afterOpenedContent(cancelled)();

    vi.advanceTimersByTime(OPENED_CONTENT_MAX_WAIT_MS);
    noteOpenedContentDrawn('text-document');

    expect(run).toHaveBeenCalledOnce();
    expect(cancelled).not.toHaveBeenCalled();
  });
});
