// @vitest-environment jsdom
// docs/specs/035-pdf-documents/scans.md "Recognising": the languages, the person's own first and ticked, at most three;
// the pages; Recognise hands both on; no language chosen says so. "Keyboard and accessibility": the progress bar.
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PdfRecognising } from '@/lib/pdf-document/usePdfRecognition';
import { PdfRecogniseDialog } from './PdfRecogniseDialog';
import { PdfRecognitionProgress } from './PdfRecognitionProgress';

const recognising = (more: Partial<PdfRecognising> = {}): PdfRecognising => ({
  asking: true,
  progress: null,
  open: vi.fn(),
  close: vi.fn(),
  recognise: vi.fn(),
  cancel: vi.fn(),
  ...more,
});

const show = (shown: PdfRecognising) =>
  render(<PdfRecogniseDialog recognising={shown} count={4} current={1} labels={[]} />);

describe('Recognise text’s dialog', () => {
  it('starts at the person’s own language and every scanned page, and hands both on', () => {
    const shown = recognising();
    show(shown);
    expect(screen.getByRole('checkbox', { name: 'English' })).toHaveProperty('checked', true);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Dutch' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'French' }));
    expect(screen.getByRole('checkbox', { name: 'German' })).toHaveProperty('disabled', true);
    fireEvent.click(screen.getByRole('button', { name: 'Recognise' }));
    expect(shown.recognise).toHaveBeenCalledWith(['eng', 'nld', 'fra'], null);
  });

  it('asks for a language where none is chosen, and reads the page in view alone', () => {
    const shown = recognising();
    show(shown);
    fireEvent.click(screen.getByRole('checkbox', { name: 'English' }));
    fireEvent.click(screen.getByRole('button', { name: 'Recognise' }));
    expect(screen.getByRole('alert').textContent).toBe('Choose a language.');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Spanish' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Current page' }));
    fireEvent.click(screen.getByRole('button', { name: 'Recognise' }));
    expect(shown.recognise).toHaveBeenCalledWith(['spa'], [1]);
  });

  it('is not there while not asked', () => {
    const { container } = show(recognising({ asking: false }));
    expect(container.innerHTML).toBe('');
  });
});

describe('the progress of recognising', () => {
  it('says the page read, tells a screen reader every five pages, and cancels', () => {
    const shown = recognising({ progress: { done: 7, total: 40 } });
    render(<PdfRecognitionProgress recognising={shown} />);
    expect(screen.getByText('Recognising text: page 8 of 40')).toBeTruthy();
    expect(screen.getByText('Recognising text: page 6 of 40').className).toContain('sr-only');
    expect(screen.queryByRole('button', { name: 'Dismiss' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(shown.cancel).toHaveBeenCalled();
  });
});
