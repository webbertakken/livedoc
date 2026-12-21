// @vitest-environment jsdom
// docs/specs/035-pdf-documents/document-tools.md "Description": the four as labelled fields, the facts as text, the
// custom properties; an Editor in Editing changes, adds (its name checked, Enter adding) and removes them and applies;
// everyone else reads them, with no Apply; reading and failure said.
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  InitialView,
  PageName,
  type PdfPropertiesRead,
  type PropertiesShown,
} from '@livedoc/pdf-documents';
import { PDF_PROPERTIES_COPY as COPY } from '@/lib/pdf-document/pdf-document-properties';
import type {
  PdfDocumentProperties,
  PdfPropertiesView,
} from '@/lib/pdf-document/usePdfDocumentProperties';
import { PdfPropertiesDialog } from './PdfPropertiesDialog';

const PAGES = [3, 4, 5].map((n) => ({ name: PageName.ofObject(n) }));

const SHOWN: PropertiesShown = {
  standard: { title: 'Contract', author: 'Ada', subject: '', keywords: '' },
  custom: [{ name: 'Client', value: 'Acme' }],
};

const READY: PdfPropertiesView = {
  phase: 'ready',
  read: { ...SHOWN } as unknown as PdfPropertiesRead,
  shown: SHOWN,
  initialView: InitialView.none(),
  facts: [
    ['File name', 'Contract.pdf'],
    ['Tagged PDF', 'No'],
  ],
};

function shown(
  view: PdfPropertiesView,
  editable = true,
  parts: Partial<Pick<PdfDocumentProperties, 'readSecurity' | 'readFonts' | 'readSize'>> = {},
) {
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
    ...parts,
  };
  render(<PdfPropertiesDialog properties={properties} pages={PAGES} />);
  return properties;
}

const field = (name: string) => screen.getByRole<HTMLInputElement>('textbox', { name });

describe('PdfPropertiesDialog', () => {
  it('says it is reading, and what could not be read', () => {
    shown({ phase: 'reading' });
    expect(screen.getByRole('status').textContent).toBe(COPY.reading);
  });

  it('says properties that cannot be read', () => {
    shown({ phase: 'failed' });
    expect(screen.getByRole('alert').textContent).toBe(COPY.failed);
  });

  it('shows the four as fields, the facts as text, and the custom ones', () => {
    shown(READY);
    expect(screen.getByRole('dialog', { name: 'Properties' })).toBeTruthy();
    expect(field('Title').value).toBe('Contract');
    expect(field('Author').value).toBe('Ada');
    expect(screen.getByText('Contract.pdf')).toBeTruthy();
    expect(field('Client').value).toBe('Acme');
  });

  it('applies what an Editor changed, added and removed', () => {
    const properties = shown(READY);
    fireEvent.change(field('Title'), { target: { value: 'Lease' } });
    fireEvent.click(screen.getByRole('button', { name: 'Remove Client' }));
    fireEvent.change(field('Name'), { target: { value: 'Office' } });
    fireEvent.change(field('Value'), { target: { value: 'Leeds' } });
    fireEvent.keyDown(field('Name'), { key: 'Enter' });
    expect(properties.apply).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: COPY.apply }));
    expect(properties.apply).toHaveBeenCalledWith(
      {
        standard: { ...SHOWN.standard, title: 'Lease' },
        custom: [{ name: 'Office', value: 'Leeds' }],
      },
      {},
    );
  });

  it('says why a custom property’s name is refused, and adds none', () => {
    shown(READY);
    fireEvent.change(field('Name'), { target: { value: 'Client' } });
    fireEvent.click(screen.getByRole('button', { name: COPY.add }));
    expect(screen.getByRole('alert').textContent).toBe(COPY.refusals.taken);
    expect(field('Name').getAttribute('aria-invalid')).toBe('true');
    fireEvent.change(field('Name'), { target: { value: 'Producer' } });
    fireEvent.click(screen.getByRole('button', { name: COPY.add }));
    expect(screen.getByRole('alert').textContent).toBe(COPY.refusals.standard);
    expect(screen.getAllByRole('button', { name: /^Remove / })).toHaveLength(1);
  });

  it('shows everyone else every field read only, with no Apply nor adding', () => {
    shown(READY, false);
    expect(field('Title').readOnly).toBe(true);
    expect(field('Client').readOnly).toBe(true);
    expect(screen.queryByRole('button', { name: COPY.apply })).toBeNull();
    expect(screen.queryByRole('group', { name: COPY.add })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Remove / })).toBeNull();
  });
});
