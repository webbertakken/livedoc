// docs/specs/013-workspace/explorer-file-drop.md "The upload list": each file's row, the batch's progress and title,
// Retry, and the arrivals a settled batch selects.
import { describe, expect, it } from 'vitest';
import { UploadQueue, type UploadFile } from './upload-queue';

const file = (id: string, size = 100, kind: UploadFile['kind'] = 'pdf'): UploadFile => ({
  id,
  name: `${id}.pdf`,
  size,
  kind,
  place: { folderId: 'f1' },
  source: new File([], id),
});

describe('UploadQueue', () => {
  it('starts empty and settled, with no title', () => {
    const q = UploadQueue.empty();
    expect(UploadQueue.isSettled(q)).toBe(true);
    expect(UploadQueue.title(q)).toBeNull();
    expect(UploadQueue.progress(q)).toBe(0);
    expect(UploadQueue.next(q)).toBeNull();
  });

  it('waits each file added, uploads them in order, and titles the batch', () => {
    const q = UploadQueue.add(UploadQueue.empty(), [file('a'), file('b'), file('c')]);
    expect(q.entries.map((e) => e.state)).toEqual(['waiting', 'waiting', 'waiting']);
    expect(UploadQueue.title(q)).toBe('Uploading 3 files');
    expect(UploadQueue.next(q)?.file.id).toBe('a');
    const started = UploadQueue.start(q, 'a');
    expect(started.entries[0]!.state).toBe('uploading');
    expect(UploadQueue.next(started)?.file.id).toBe('b');
  });

  it('weighs the batch progress by bytes, and clamps a file progress to 0..1', () => {
    let q = UploadQueue.add(UploadQueue.empty(), [file('a', 300), file('b', 100)]);
    q = UploadQueue.report(UploadQueue.start(q, 'a'), 'a', 0.5);
    expect(UploadQueue.progress(q)).toBeCloseTo(150 / 400);
    q = UploadQueue.report(q, 'a', 7);
    expect(q.entries[0]!.share).toBe(1);
    q = UploadQueue.report(q, 'a', -1);
    expect(q.entries[0]!.share).toBe(0);
  });

  it('counts an empty file as one byte, so a batch of them still moves', () => {
    const q = UploadQueue.added(UploadQueue.add(UploadQueue.empty(), [file('a', 0)]), 'a', 'd1');
    expect(UploadQueue.progress(q)).toBe(1);
  });

  it('marks a file added with its document, and titles a settled batch', () => {
    let q = UploadQueue.add(UploadQueue.empty(), [file('a'), file('b')]);
    q = UploadQueue.added(q, 'a', 'doc-a');
    expect(UploadQueue.isSettled(q)).toBe(false);
    q = UploadQueue.added(q, 'b', 'doc-b');
    expect(UploadQueue.isSettled(q)).toBe(true);
    expect(UploadQueue.title(q)).toBe('2 files added');
    expect(UploadQueue.arrivals(q)).toEqual(['doc-a', 'doc-b']);
    expect(UploadQueue.progress(q)).toBe(1);
  });

  it('says one file in the singular', () => {
    const q = UploadQueue.add(UploadQueue.empty(), [file('a')]);
    expect(UploadQueue.title(q)).toBe('Uploading 1 file');
    expect(UploadQueue.title(UploadQueue.added(q, 'a', 'd'))).toBe('1 file added');
  });

  it('keeps a failure with its reason, titles it, and retries it in place', () => {
    let q = UploadQueue.add(UploadQueue.empty(), [file('a'), file('b')]);
    q = UploadQueue.added(q, 'a', 'doc-a');
    q = UploadQueue.failed(UploadQueue.start(q, 'b'), 'b', 'Not stored');
    expect(q.entries[1]).toMatchObject({ state: 'failed', reason: 'Not stored', share: 0 });
    expect(UploadQueue.isSettled(q)).toBe(true);
    expect(UploadQueue.title(q)).toBe('1 file added, 1 failed');
    expect(UploadQueue.hasFailures(q)).toBe(true);
    q = UploadQueue.retry(q, 'b');
    expect(q.entries[1]).toMatchObject({ state: 'waiting', share: 0 });
    expect(q.entries[1]).not.toHaveProperty('reason');
    expect(UploadQueue.next(q)?.file.id).toBe('b');
  });

  it('retries every failure at once, and leaves the rest alone', () => {
    let q = UploadQueue.add(UploadQueue.empty(), [file('a'), file('b'), file('c')]);
    q = UploadQueue.failed(q, 'a', 'x');
    q = UploadQueue.added(q, 'b', 'doc-b');
    q = UploadQueue.failed(q, 'c', 'y');
    q = UploadQueue.retryAll(q);
    expect(q.entries.map((e) => e.state)).toEqual(['waiting', 'added', 'waiting']);
  });

  it('titles a batch of only failures', () => {
    const q = UploadQueue.failed(UploadQueue.add(UploadQueue.empty(), [file('a')]), 'a', 'x');
    expect(UploadQueue.title(q)).toBe('1 file failed');
  });

  it('adds a later drop to the open list, and leaves an unknown id unchanged', () => {
    let q = UploadQueue.add(UploadQueue.empty(), [file('a')]);
    q = UploadQueue.added(q, 'a', 'doc-a');
    q = UploadQueue.add(q, [file('b')]);
    expect(UploadQueue.title(q)).toBe('Uploading 2 files');
    expect(UploadQueue.added(q, 'nope', 'x')).toEqual(q);
  });

  it('marks a preview pending until it settles, and one with none to draw done at once', () => {
    let q = UploadQueue.add(UploadQueue.empty(), [file('a'), file('b')]);
    q = UploadQueue.added(UploadQueue.added(q, 'a', 'doc-a', true), 'b', 'doc-b');
    expect(q.entries.map((e) => e.preview)).toEqual(['pending', 'done']);
    q = UploadQueue.previewed(q, 'a');
    expect(q.entries.map((e) => e.preview)).toEqual(['done', 'done']);
  });

  it('selects only the arrivals of files still listed, in drop order', () => {
    let q = UploadQueue.add(UploadQueue.empty(), [file('a'), file('b')]);
    q = UploadQueue.added(UploadQueue.added(q, 'b', 'doc-b'), 'a', 'doc-a');
    expect(UploadQueue.arrivals(q)).toEqual(['doc-a', 'doc-b']);
  });

  it('counts a failed file as done in the batch progress, and leaves it out of the arrivals', () => {
    let q = UploadQueue.add(UploadQueue.empty(), [file('a', 100), file('b', 100), file('c', 200)]);
    q = UploadQueue.failed(q, 'a', 'x');
    q = UploadQueue.added(q, 'b', 'doc-b');
    expect(UploadQueue.progress(q)).toBeCloseTo(200 / 400);
    expect(UploadQueue.arrivals(q)).toEqual(['doc-b']);
  });
});
