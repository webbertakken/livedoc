// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DRAG_HOVER_TOGGLE_MS, useDocumentDropTarget } from './useDocumentDropTarget';
import {
  DOCUMENT_DRAG_MIME,
  DOCUMENT_LOCAL_ONLY_DRAG_MIME,
  DOCUMENTS_DRAG_MIME,
} from './explorer-drag-mime';

function Target(
  props: Parameters<typeof useDocumentDropTarget>[1] & { onDrop?: (ids: string[]) => void },
) {
  const { onDrop, ...opts } = props;
  const drop = useDocumentDropTarget(onDrop, opts);
  return (
    <div data-testid="target" data-over={drop.isDragOver} {...drop.handlers}>
      <span data-testid="child">Folder</span>
    </div>
  );
}

function transfer(types: string[], data: Record<string, string> = {}) {
  return { types, getData: (t: string) => data[t] ?? '', dropEffect: 'none' };
}
const docDrag = (id = 'd1', extra: string[] = []) =>
  transfer([DOCUMENT_DRAG_MIME, ...extra], { [DOCUMENT_DRAG_MIME]: id });

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('useDocumentDropTarget', () => {
  it('rings while a document is over it and files it on drop', () => {
    const onDrop = vi.fn();
    render(<Target onDrop={onDrop} />);
    const target = screen.getByTestId('target');
    fireEvent.dragOver(target, { dataTransfer: docDrag() });
    expect(target.dataset.over).toBe('true');
    fireEvent.drop(target, { dataTransfer: docDrag('d7') });
    expect(onDrop).toHaveBeenCalledWith(['d7']);
    expect(target.dataset.over).toBe('false');
  });

  // docs/specs/013-workspace/explorer-selection.md "Acting on the selection": a folder takes a selection as one.
  it('files a selection dragged together, all at once', () => {
    const onDrop = vi.fn();
    render(<Target onDrop={onDrop} />);
    const target = screen.getByTestId('target');
    const drag = transfer([DOCUMENT_DRAG_MIME, DOCUMENTS_DRAG_MIME], {
      [DOCUMENT_DRAG_MIME]: 'b',
      [DOCUMENTS_DRAG_MIME]: 'b\na',
    });
    fireEvent.dragOver(target, { dataTransfer: drag });
    fireEvent.drop(target, { dataTransfer: drag });
    expect(onDrop).toHaveBeenCalledExactlyOnceWith(['b', 'a']);
  });

  it('ignores a drag that carries no document', () => {
    const onDrop = vi.fn();
    render(<Target onDrop={onDrop} />);
    const target = screen.getByTestId('target');
    fireEvent.dragOver(target, { dataTransfer: transfer(['text/plain']) });
    expect(target.dataset.over).toBe('false');
    fireEvent.drop(target, { dataTransfer: transfer(['text/plain']) });
    expect(onDrop).not.toHaveBeenCalled();
  });

  it('refuses a document that lives only in this browser when asked to', () => {
    const onDrop = vi.fn();
    render(<Target onDrop={onDrop} refuseLocalOnly />);
    const target = screen.getByTestId('target');
    const drag = docDrag('d1', [DOCUMENT_LOCAL_ONLY_DRAG_MIME]);
    fireEvent.dragOver(target, { dataTransfer: drag });
    expect(target.dataset.over).toBe('false');
    fireEvent.drop(target, { dataTransfer: drag });
    expect(onDrop).not.toHaveBeenCalled();
  });

  it('toggles once after a long hover, not again while the hover lasts', () => {
    const onLongHover = vi.fn();
    render(<Target onDrop={vi.fn()} onLongHover={onLongHover} />);
    const target = screen.getByTestId('target');
    fireEvent.dragOver(target, { dataTransfer: docDrag() });
    act(() => {
      vi.advanceTimersByTime(DRAG_HOVER_TOGGLE_MS - 1);
    });
    expect(onLongHover).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(onLongHover).toHaveBeenCalledTimes(1);
    fireEvent.dragOver(target, { dataTransfer: docDrag() });
    act(() => {
      vi.advanceTimersByTime(DRAG_HOVER_TOGGLE_MS * 3);
    });
    expect(onLongHover).toHaveBeenCalledTimes(1);
  });

  it('toggles again on the next long hover after the drag left', () => {
    const onLongHover = vi.fn();
    render(<Target onDrop={vi.fn()} onLongHover={onLongHover} />);
    const target = screen.getByTestId('target');
    fireEvent.dragOver(target, { dataTransfer: docDrag() });
    act(() => {
      vi.advanceTimersByTime(DRAG_HOVER_TOGGLE_MS);
    });
    fireEvent.dragLeave(target);
    fireEvent.dragOver(target, { dataTransfer: docDrag() });
    act(() => {
      vi.advanceTimersByTime(DRAG_HOVER_TOGGLE_MS);
    });
    expect(onLongHover).toHaveBeenCalledTimes(2);
  });

  it('cancels a pending toggle when the drag leaves early', () => {
    const onLongHover = vi.fn();
    render(<Target onDrop={vi.fn()} onLongHover={onLongHover} />);
    const target = screen.getByTestId('target');
    fireEvent.dragOver(target, { dataTransfer: docDrag() });
    act(() => {
      vi.advanceTimersByTime(DRAG_HOVER_TOGGLE_MS / 2);
    });
    fireEvent.dragLeave(target);
    act(() => {
      vi.advanceTimersByTime(DRAG_HOVER_TOGGLE_MS);
    });
    expect(onLongHover).not.toHaveBeenCalled();
    expect(target.dataset.over).toBe('false');
  });

  it('keeps the hover while the drag only crosses into its own children', () => {
    const onLongHover = vi.fn();
    render(<Target onDrop={vi.fn()} onLongHover={onLongHover} />);
    const target = screen.getByTestId('target');
    fireEvent.dragEnter(target, { dataTransfer: docDrag() });
    fireEvent.dragOver(target, { dataTransfer: docDrag() });
    // Into the child: it enters the child (bubbling here) before it leaves the row itself.
    fireEvent.dragEnter(screen.getByTestId('child'), { dataTransfer: docDrag() });
    fireEvent.dragLeave(target);
    act(() => {
      vi.advanceTimersByTime(DRAG_HOVER_TOGGLE_MS);
    });
    expect(onLongHover).toHaveBeenCalledTimes(1);
    expect(target.dataset.over).toBe('true');
    // Out of the child and out of the row: now it has left.
    fireEvent.dragLeave(screen.getByTestId('child'));
    expect(target.dataset.over).toBe('false');
  });

  it('cancels a pending toggle on drop', () => {
    const onLongHover = vi.fn();
    render(<Target onDrop={vi.fn()} onLongHover={onLongHover} />);
    const target = screen.getByTestId('target');
    fireEvent.dragOver(target, { dataTransfer: docDrag() });
    fireEvent.drop(target, { dataTransfer: docDrag() });
    act(() => {
      vi.advanceTimersByTime(DRAG_HOVER_TOGGLE_MS);
    });
    expect(onLongHover).not.toHaveBeenCalled();
  });

  it('accepts nothing without a drop callback', () => {
    render(<Target />);
    const target = screen.getByTestId('target');
    fireEvent.dragOver(target, { dataTransfer: docDrag() });
    expect(target.dataset.over).toBe('false');
  });

  // docs/specs/013-workspace/explorer-file-drop.md "While dragging": a folder that takes files rings for a file drag
  // too, says so while it does, and takes the files on drop, stopping them from landing anywhere else.
  it('rings for files from the computer where it takes them, and hands them over on drop', () => {
    const onDropFiles = vi.fn();
    const onFilesHover = vi.fn();
    render(<Target onDropFiles={onDropFiles} onFilesHover={onFilesHover} />);
    const target = screen.getByTestId('target');
    const files = [new File(['x'], 'a.pdf')];
    const fileDrag = { ...transfer(['Files']), files };
    fireEvent.dragEnter(target, { dataTransfer: fileDrag });
    fireEvent.dragOver(target, { dataTransfer: fileDrag });
    expect(target.dataset.over).toBe('true');
    expect(onFilesHover).toHaveBeenLastCalledWith(true);
    const dropped = new Event('drop', { bubbles: true, cancelable: true });
    Object.assign(dropped, { dataTransfer: fileDrag });
    const reachedWindow = vi.fn();
    window.addEventListener('drop', reachedWindow);
    act(() => {
      target.dispatchEvent(dropped);
    });
    window.removeEventListener('drop', reachedWindow);
    expect(onDropFiles).toHaveBeenCalledWith(files);
    expect(reachedWindow).not.toHaveBeenCalled();
    expect(onFilesHover).toHaveBeenLastCalledWith(false);
    expect(target.dataset.over).toBe('false');
  });

  it('takes no files where it has no file callback, and no documents where it has only that', () => {
    const onDropFiles = vi.fn();
    render(<Target onDropFiles={onDropFiles} />);
    const target = screen.getByTestId('target');
    fireEvent.dragOver(target, { dataTransfer: docDrag() });
    expect(target.dataset.over).toBe('false');
    cleanup();
    render(<Target onDrop={vi.fn()} />);
    const other = screen.getByTestId('target');
    fireEvent.dragOver(other, { dataTransfer: transfer(['Files']) });
    expect(other.dataset.over).toBe('false');
  });

  it('opens an expandable row under a file drag that rests on it', () => {
    const onLongHover = vi.fn();
    render(<Target onDropFiles={vi.fn()} onLongHover={onLongHover} />);
    fireEvent.dragOver(screen.getByTestId('target'), { dataTransfer: transfer(['Files']) });
    act(() => {
      vi.advanceTimersByTime(DRAG_HOVER_TOGGLE_MS);
    });
    expect(onLongHover).toHaveBeenCalledTimes(1);
  });

  it('stops saying it is hovered when the file drag leaves', () => {
    const onFilesHover = vi.fn();
    render(<Target onDropFiles={vi.fn()} onFilesHover={onFilesHover} />);
    const target = screen.getByTestId('target');
    fireEvent.dragEnter(target, { dataTransfer: transfer(['Files']) });
    fireEvent.dragOver(target, { dataTransfer: transfer(['Files']) });
    fireEvent.dragLeave(target, { dataTransfer: transfer(['Files']) });
    expect(onFilesHover).toHaveBeenLastCalledWith(false);
  });

  it('counts no enter of a drag it does not take, files nothing for a drop naming no document', () => {
    const onDrop = vi.fn();
    render(<Target onDrop={onDrop} />);
    const target = screen.getByTestId('target');
    fireEvent.dragEnter(target, { dataTransfer: transfer(['text/plain']) });
    fireEvent.dragOver(target, { dataTransfer: docDrag() });
    fireEvent.drop(target, { dataTransfer: docDrag('') });
    expect(onDrop).not.toHaveBeenCalled();
    expect(target.dataset.over).toBe('false');
  });

  it('cancels a pending toggle when it goes', () => {
    const onLongHover = vi.fn();
    const { unmount } = render(<Target onDrop={vi.fn()} onLongHover={onLongHover} />);
    fireEvent.dragOver(screen.getByTestId('target'), { dataTransfer: docDrag() });
    unmount();
    act(() => {
      vi.advanceTimersByTime(DRAG_HOVER_TOGGLE_MS);
    });
    expect(onLongHover).not.toHaveBeenCalled();
  });

  // explorer-file-drop.md "Vocabulary": a document dragged by its picture is moved, never uploaded as the picture.
  it('files a document dragged with a picture file, never taking the file', () => {
    const onDrop = vi.fn();
    const onDropFiles = vi.fn();
    render(<Target onDrop={onDrop} onDropFiles={onDropFiles} />);
    const target = screen.getByTestId('target');
    const picture = {
      ...docDrag('d9', ['Files', 'text/uri-list']),
      files: [new File(['x'], 'thumbnail.png', { type: 'image/png' })],
    };
    fireEvent.dragOver(target, { dataTransfer: picture });
    expect(picture.dropEffect).toBe('move');
    fireEvent.drop(target, { dataTransfer: picture });
    expect(onDrop).toHaveBeenCalledWith(['d9']);
    expect(onDropFiles).not.toHaveBeenCalled();
  });
});
