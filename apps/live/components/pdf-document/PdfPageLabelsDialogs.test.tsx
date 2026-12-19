// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PdfPageLabels } from '@/lib/pdf-document/usePdfPageLabels';
import { PdfPageLabelsDialogs } from './PdfPageLabelsDialogs';

// docs/specs/035-pdf-documents/organising-pages.md "Page labels", "Keyboard and accessibility", "Errors".

function labelsOf(answer: string | null = null): PdfPageLabels {
  return {
    actions: {},
    asking: {
      count: 14,
      fields: { all: false, from: '2', to: '6', style: 'i', prefix: '', start: '1' },
    },
    said: 'Pages 1 to 4 labelled i to iv.',
    ask: vi.fn(),
    apply: vi.fn(() => answer),
    cancel: vi.fn(),
  };
}

const field = (name: string) => screen.getByRole<HTMLInputElement>('textbox', { name });
const line = () => document.querySelector('[data-pdf-labels-line]')?.textContent;

describe('Page labels', () => {
  it('opens on the pages asked, their style, and the labels they will take', () => {
    render(<PdfPageLabelsDialogs labels={labelsOf()} />);
    expect(screen.getByRole('dialog', { name: 'Page labels' })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Pages' })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'From' })).toHaveProperty('checked', true);
    expect(field('From page').value).toBe('2');
    expect(field('To page').value).toBe('6');
    expect(screen.getByRole<HTMLSelectElement>('combobox', { name: 'Style' }).value).toBe('i');
    expect(line()).toBe('Labels: i, ii, iii, …');
    expect(screen.getByText('Pages 1 to 4 labelled i to iv.')).toBeTruthy();
  });

  it('shows the labels as the fields change, and applies what is typed', () => {
    const labels = labelsOf();
    render(<PdfPageLabelsDialogs labels={labels} />);
    fireEvent.change(screen.getByRole('combobox', { name: 'Style' }), { target: { value: '1' } });
    fireEvent.change(field('Prefix'), { target: { value: 'A-' } });
    fireEvent.change(field('Start at'), { target: { value: '7' } });
    expect(line()).toBe('Labels: A-7, A-8, A-9, …');
    fireEvent.click(screen.getByRole('radio', { name: 'All pages' }));
    expect(field('From page').disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(labels.apply).toHaveBeenCalledWith({
      all: true,
      from: '2',
      to: '6',
      style: '1',
      prefix: 'A-',
      start: '7',
    });
  });

  it('says what it cannot take as an alert under the fields', () => {
    render(<PdfPageLabelsDialogs labels={labelsOf('The first page comes after the last.')} />);
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(screen.getByRole('alert').textContent).toBe('The first page comes after the last.');
    expect(field('Start at').getAttribute('aria-invalid')).toBe('true');
  });
});
