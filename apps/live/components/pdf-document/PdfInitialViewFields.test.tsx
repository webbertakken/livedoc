// @vitest-environment jsdom
// docs/specs/035-pdf-documents/document-tools.md "Initial view": on Description, the page as a number of the pages,
// the zoom (Default, the fits, View > Zoom's percentages, the file's own among them), the page display and the
// bookmarks panel; an Editor in Editing changes them, applied with the rest, each part only where it changed;
// everyone else reads them as text.
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  InitialView,
  PageName,
  type PdfPropertiesRead,
  type PropertiesShown,
} from '@livedoc/pdf-documents';
import { PDF_INITIAL_VIEW_COPY as COPY } from '@/lib/pdf-document/pdf-initial-view';
import type {
  PdfDocumentProperties,
  PdfPropertiesView,
} from '@/lib/pdf-document/usePdfDocumentProperties';
import { PdfPropertiesDialog } from './PdfPropertiesDialog';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

const PAGES = [3, 4, 5].map((n) => ({ name: PageName.ofObject(n) }));
const SHOWN: PropertiesShown = {
  standard: { title: '', author: '', subject: '', keywords: '' },
  custom: [],
};

function shown(initialView: InitialView, editable = true) {
  const view: PdfPropertiesView = {
    phase: 'ready',
    read: SHOWN as unknown as PdfPropertiesRead,
    shown: SHOWN,
    initialView,
    facts: [],
  };
  const properties: PdfDocumentProperties = {
    actions: {},
    view,
    editable,
    said: '',
    open: vi.fn(),
    apply: vi.fn(),
    close: vi.fn(),
    readSecurity: vi.fn(async () => null),
    readFonts: vi.fn(async () => null),
    readSize: vi.fn(async () => null),
    readXmp: vi.fn(async () => null),
  };
  render(<PdfPropertiesDialog properties={properties} pages={PAGES} />);
  return properties;
}

const apply = () => fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
const select = (name: string) => screen.getByRole<HTMLSelectElement>('combobox', { name });

describe('Initial view', () => {
  it('shows the file’s page by its place now, its zoom, display and panel', () => {
    shown({ page: 'p:4', zoom: 'fit-page', display: 'two-cover', panel: true });
    expect(screen.getByRole<HTMLInputElement>('spinbutton', { name: COPY.page }).value).toBe('2');
    expect(select(COPY.zoom).value).toBe('fit-page');
    expect(select(COPY.display).value).toBe('two-cover');
    expect(screen.getByRole<HTMLInputElement>('checkbox', { name: COPY.panel }).checked).toBe(true);
  });

  it('lists the file’s own zoom among the percentages, in its place', () => {
    shown({ ...InitialView.none(), zoom: 0.66 });
    const options = [...select(COPY.zoom).options].map((option) => option.text);
    expect(options.slice(0, 3)).toEqual(['Default', 'Fit width', 'Fit page']);
    expect(options.indexOf('66%')).toBe(options.indexOf('50%') + 1);
    expect(select(COPY.zoom).value).toBe('0.66');
  });

  it('applies only the parts changed, the page by its name', () => {
    const properties = shown(InitialView.none());
    fireEvent.change(screen.getByRole('spinbutton', { name: COPY.page }), {
      target: { value: '3' },
    });
    fireEvent.change(select(COPY.zoom), { target: { value: '1.5' } });
    fireEvent.click(screen.getByRole('checkbox', { name: COPY.panel }));
    apply();
    expect(properties.apply).toHaveBeenCalledWith(SHOWN, {
      page: 'p:5',
      zoom: 1.5,
      panel: true,
    });
  });

  it('keeps a typed page within the pages, and applies nothing unchanged', () => {
    const properties = shown({ ...InitialView.none(), page: 'p:4' });
    const page = screen.getByRole<HTMLInputElement>('spinbutton', { name: COPY.page });
    fireEvent.change(page, { target: { value: '40' } });
    expect(page.value).toBe('3');
    fireEvent.change(page, { target: { value: '2' } });
    fireEvent.change(select(COPY.display), { target: { value: 'single' } });
    apply();
    expect(properties.apply).toHaveBeenCalledWith(SHOWN, { display: 'single' });
  });

  it('shows everyone else the initial view as text', () => {
    shown({ page: null, zoom: 2, display: 'continuous', panel: false }, false);
    expect(screen.queryByRole('combobox', { name: COPY.zoom })).toBeNull();
    const section = screen.getByRole('region', { name: COPY.title });
    expect(section.textContent).toContain('1 of 3');
    expect(section.textContent).toContain('200%');
    expect(section.textContent).toContain('Continuous');
  });
});
