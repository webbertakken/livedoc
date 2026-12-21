// @vitest-environment jsdom
// docs/specs/035-pdf-documents/scans.md "Reviewing recognised text": "Word 1 of 2, page 1" politely, the word's
// picture drawn from the page, Read as holding what was read; Accept (Enter too) with what it holds, dimmed when
// empty; Skip; Cancel; after the last word, done.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PdfRecognisedReviewing } from '@/lib/pdf-document/usePdfRecognisedReview';
import type { ReviewWord } from '@/lib/pdf-document/pdf-recognised-review';
import { debugLog } from '@/lib/debug-log';
import { PdfRecognisedReviewDialog, REVIEW_DONE } from './PdfRecognisedReviewDialog';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
vi.mock('@/lib/pdf-document/pdf-paint', () => ({ paintPicture: vi.fn() }));

const WORDS: ReviewWord[] = [
  { page: 'p:3', index: 0, at: 0, text: 'Blur', box: [72, 700, 110, 714] },
  { page: 'p:3', index: 0, at: 1, text: 'Hazy', box: [116, 700, 160, 714] },
];

const reviewing = (over: Partial<PdfRecognisedReviewing> = {}): PdfRecognisedReviewing => ({
  queue: WORDS,
  position: 0,
  accept: vi.fn(),
  skip: vi.fn(),
  close: vi.fn(),
  ...over,
});

const bitmap = {
  width: 1,
  height: 1,
  rgba: new Uint8ClampedArray(4),
  toView: [1, 0, 0, 1, 0, 0] as const,
};
const engine = () => ({
  pageMatrix: vi.fn(async () => [1, 0, 0, -1, 0, 792] as const),
  drawTile: vi.fn(async () => bitmap),
});

describe('PdfRecognisedReviewDialog', () => {
  it('draws nothing while closed', () => {
    const { container } = render(
      <PdfRecognisedReviewDialog reviewing={reviewing({ queue: null })} engine={null} />,
    );
    expect(container.innerHTML).toBe('');
  });

  it('shows the word, its picture and what was read; Accept, Skip and Cancel', async () => {
    const asked = reviewing();
    const drawing = engine();
    render(<PdfRecognisedReviewDialog reviewing={asked} engine={drawing} />);
    await act(async () => {});
    expect(screen.getByRole('status').textContent).toBe('Word 1 of 2, page 1');
    expect(screen.getByRole('img', { name: 'The word as scanned' })).toBeTruthy();
    expect(drawing.drawTile).toHaveBeenCalledWith(0, 3, 0, {
      x: 210,
      y: 228,
      width: 126,
      height: 54,
    });
    const field = screen.getByRole<HTMLInputElement>('textbox', { name: 'Read as' });
    expect(field.value).toBe('Blur');
    fireEvent.change(field, { target: { value: 'Blue' } });
    fireEvent.click(screen.getByRole('button', { name: 'Accept' }));
    expect(asked.accept).toHaveBeenCalledWith('Blue');
    fireEvent.change(field, { target: { value: ' ' } });
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Accept' }).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(asked.skip).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(asked.close).toHaveBeenCalled();
  });

  it('logs a word whose picture could not be drawn', async () => {
    const drawing = { ...engine(), drawTile: vi.fn(async () => null) };
    render(<PdfRecognisedReviewDialog reviewing={reviewing()} engine={drawing} />);
    await act(async () => {});
    expect(debugLog).toHaveBeenCalledWith('[pdf] recognised-word-picture-failed page=1');
  });

  it('says every word has been reviewed, with Done', () => {
    const asked = reviewing({ position: 2 });
    render(<PdfRecognisedReviewDialog reviewing={asked} engine={null} />);
    expect(screen.getByText(REVIEW_DONE)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(asked.close).toHaveBeenCalled();
  });
});
