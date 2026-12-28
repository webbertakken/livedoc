// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TabOpening } from '@livedoc/document';
import { runInlineScript } from '@livedoc/vitest-config/inline-script';
import { EARLY_MODE_SCRIPT } from '@/app/new/early-mode-choice';
import { NewDocumentWizard } from './NewDocumentWizard';

// docs/specs/007-editor/new-document-route.md "One-step wizard": the wizard asks what you are making, and choosing a
// mode creates the document at once; it never asks where the document goes or what it is called.
afterEach(() => {
  cleanup();
  delete (window as { __lvdEarlyMode?: unknown }).__lvdEarlyMode;
});

function wizard(
  over: {
    busy?: boolean;
    initialMode?: TabOpening | null;
    refusals?: Partial<Record<'pdf-document', string>>;
  } = {},
) {
  const props = {
    onCreate: vi.fn(),
    onCreateKind: vi.fn(),
    onSkip: vi.fn(),
    onBackOut: vi.fn(),
    onOpenExisting: vi.fn(),
  };
  render(<NewDocumentWizard {...props} {...over} />);
  return props;
}

describe('NewDocumentWizard', () => {
  it('asks only what you are making: no Location step, no name, no rail', () => {
    wizard();
    expect(screen.getByRole('group', { name: 'What are you making?' })).toBeTruthy();
    expect(screen.queryByText('Location')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Next/ })).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('radiogroup', { name: 'Save location' })).toBeNull();
  });

  // new-document-route.md "A choice before hydration": the inline script keeps the click; the wizard makes it, once.
  it('creates a card clicked before it mounted, once, with that card chosen', () => {
    runInlineScript(EARLY_MODE_SCRIPT, { window, document });
    const early = document.body.appendChild(document.createElement('button'));
    early.dataset.newMode = 'draw';
    fireEvent.click(early);
    early.remove();
    const p = wizard();
    expect(p.onCreate).toHaveBeenCalledExactlyOnceWith('whiteboard');
    expect(screen.getByRole('button', { name: /^Sketch:/ }).getAttribute('aria-pressed')).toBe(
      'true',
    );
  });

  it("creates a chosen mode's blank at once", () => {
    const p = wizard();
    fireEvent.click(screen.getByRole('button', { name: /^Sketch:/ }));
    expect(p.onCreate).toHaveBeenCalledWith('whiteboard');
  });

  it('creates from the number keys too', () => {
    const p = wizard();
    fireEvent.keyDown(screen.getByRole('group', { name: 'What are you making?' }), { key: '4' });
    expect(p.onCreate).toHaveBeenCalledWith('blank-plan');
  });

  // new-document-route.md "Choosing a mode": the three kinds; PDF document blank or from a file.
  it('creates a document kind, and a PDF from a file', () => {
    const p = wizard();
    fireEvent.click(screen.getByRole('button', { name: /^Text document:/ }));
    expect(p.onCreateKind).toHaveBeenCalledWith('text-document', 'blank');
    fireEvent.click(screen.getByRole('button', { name: 'Open a PDF file' }));
    expect(p.onCreateKind).toHaveBeenLastCalledWith('pdf-document', 'file');
    expect(p.onCreate).not.toHaveBeenCalled();
  });

  // new-document-menu.md "PDF document without file storage" (D852).
  it('dims a refused kind with its reason; its card and number key make nothing', () => {
    const p = wizard({ refusals: { 'pdf-document': 'This server has no file storage.' } });
    const card = screen.getByRole('button', { name: /^PDF document:/ });
    expect(card.getAttribute('aria-disabled')).toBe('true');
    expect(card.textContent).toContain('This server has no file storage.');
    expect(screen.queryByRole('button', { name: 'Open a PDF file' })).toBeNull();
    fireEvent.click(card);
    fireEvent.keyDown(screen.getByRole('group', { name: 'What are you making?' }), { key: '7' });
    expect(p.onCreateKind).not.toHaveBeenCalled();
    expect(card.getAttribute('aria-pressed')).toBe('false');
  });

  it("creates the preset mode's blank from Create, else a Blank Diagram", () => {
    const p = wizard({ initialMode: 'plan' });
    expect(screen.getByRole('button', { name: /^Plan:/ }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));
    expect(p.onCreate).toHaveBeenCalledWith('blank-plan');
    cleanup();
    // No preset, no Pages card: Create makes a Blank Diagram.
    const q = wizard();
    expect(screen.queryByRole('button', { name: /^Pages:/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));
    expect(q.onCreate).toHaveBeenCalledWith('blank');
  });

  it('Skips to the blank defaults', () => {
    const p = wizard();
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(p.onSkip).toHaveBeenCalledTimes(1);
    expect(p.onCreate).not.toHaveBeenCalled();
  });

  it('backs out with Escape and the X, creating nothing', () => {
    const p = wizard();
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(p.onBackOut).toHaveBeenCalledTimes(2);
    expect(p.onCreate).not.toHaveBeenCalled();
    expect(p.onSkip).not.toHaveBeenCalled();
  });

  it('opens the Explorer from Open Existing Document', () => {
    const p = wizard();
    fireEvent.click(screen.getByRole('button', { name: 'Open Existing Document' }));
    expect(p.onOpenExisting).toHaveBeenCalledTimes(1);
  });

  it('while creating, shows it, and creates nothing more nor backs out', () => {
    const p = wizard({ busy: true, initialMode: 'plan' });
    expect(screen.getByRole('button', { name: /Creating/ })).toHaveProperty('disabled', true);
    expect(screen.getByRole('button', { name: /^Plan:/ }).getAttribute('aria-busy')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: /^Sketch:/ }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(p.onCreate).not.toHaveBeenCalled();
    expect(p.onBackOut).not.toHaveBeenCalled();
  });

  it('has no Start Blank or Just Draw button of its own', () => {
    wizard();
    expect(screen.queryByRole('button', { name: /just draw/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /^start blank$/i })).toBeNull();
  });
});
