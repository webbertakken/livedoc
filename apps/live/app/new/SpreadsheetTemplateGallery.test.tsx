// @vitest-environment jsdom
// docs/specs/029-sheets/templates.md "Where they show": the spreadsheet gallery as a page.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { SpreadsheetTemplateGallery } from './SpreadsheetTemplateGallery';

describe('the spreadsheet template gallery page', () => {
  it('offers a blank spreadsheet, then its groups’ fifteen templates by name', () => {
    render(<SpreadsheetTemplateGallery busy={false} onChoose={() => {}} />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Template gallery');
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'Start a new spreadsheet',
      'Money',
      'Work',
      'People and Life',
    ]);
    expect(screen.getAllByRole('button')).toHaveLength(16);
  });

  it('chooses a template, or the blank', () => {
    const onChoose = vi.fn<(choice: string) => void>();
    render(<SpreadsheetTemplateGallery busy={false} onChoose={onChoose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Budget Planner' }));
    fireEvent.click(screen.getByRole('button', { name: 'Blank spreadsheet' }));
    expect(onChoose.mock.calls).toEqual([['budget-planner'], ['blank']]);
  });

  it('takes no second choice while the first is being made', () => {
    render(<SpreadsheetTemplateGallery busy onChoose={() => {}} />);
    for (const button of screen.getAllByRole('button'))
      expect((button as HTMLButtonElement).disabled).toBe(true);
  });
});
