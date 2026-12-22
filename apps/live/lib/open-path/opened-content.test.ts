import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  afterOpenedContent,
  noteOpenedContentDrawn,
  openedContentComing,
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

  it('waits past its longest wait while a surface says its content is on its way, and no longer', () => {
    vi.useFakeTimers();
    const run = vi.fn();
    afterOpenedContent(run);
    const ended = openedContentComing();

    vi.advanceTimersByTime(OPENED_CONTENT_MAX_WAIT_MS * 2);
    expect(run).not.toHaveBeenCalled();

    // Said twice, as an effect cleaned up after the surface has said so itself.
    ended();
    ended();
    vi.advanceTimersByTime(OPENED_CONTENT_MAX_WAIT_MS);
    expect(run).toHaveBeenCalledOnce();
  });
});
