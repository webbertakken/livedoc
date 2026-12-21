// @vitest-environment jsdom
// docs/specs/035-pdf-documents/document-tools.md "Tabs", "Security", "Fonts": the tabs in order, Size dimmed; Security
// and Fonts read as first chosen, saying so meanwhile and where they cannot be read; Description kept as typed across
// a tab; Security's protection, permissions, signatures, scripts and what the file wanted; Fonts' table.
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  InitialView,
  PageName,
  type PdfFontsRead,
  type PdfPropertiesRead,
  type PdfSizeRead,
  type PropertiesShown,
} from '@livedoc/pdf-documents';
import {
  PDF_PROPERTIES_TABS_COPY as COPY,
  type PdfSecurityShown,
} from '@/lib/pdf-document/pdf-properties-tabs';
import type { PdfDocumentProperties } from '@/lib/pdf-document/usePdfDocumentProperties';
import { PdfPropertiesDialog } from './PdfPropertiesDialog';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

const SHOWN: PropertiesShown = {
  standard: { title: 'Contract', author: '', subject: '', keywords: '' },
  custom: [],
};
const ALLOWED = {
  print: true,
  printSharp: true,
  changeContent: true,
  copy: true,
  mark: true,
  fill: true,
  organise: true,
};
const SECURITY: PdfSecurityShown = {
  encryption: { algorithm: 'AES-256', bits: 256, openPassword: false, permissionsPassword: true },
  wanted: new Map([
    ['launch', 2],
    ['script', 1],
  ]),
  scripts: 1,
  cut: false,
  permissions: { ...ALLOWED, print: false, copy: false },
  signatures: 2,
};
const SIZE: PdfSizeRead = {
  bytes: 2_000_000,
  parts: new Map([
    ['pictures', 1_500_000],
    ['fonts', 0],
    ['content', 300_000],
    ['other', 200_000],
  ]),
};
const FONTS: PdfFontsRead = {
  fonts: [
    { name: 'Arial-BoldMT', kind: 'truetype', embedding: 'subset', encoding: 'WinAnsiEncoding' },
    { name: 'Helvetica', kind: 'type1', embedding: 'not-embedded', encoding: 'Built-in' },
  ],
  cut: false,
};

function shown(parts: Partial<PdfDocumentProperties> = {}) {
  const properties: PdfDocumentProperties = {
    actions: {},
    view: {
      phase: 'ready',
      read: SHOWN as unknown as PdfPropertiesRead,
      shown: SHOWN,
      initialView: InitialView.none(),
      facts: [],
    },
    editable: true,
    said: '',
    open: vi.fn(),
    apply: vi.fn(),
    close: vi.fn(),
    readSecurity: vi.fn(async () => SECURITY),
    readFonts: vi.fn(async () => FONTS),
    readSize: vi.fn(async () => SIZE),
    readXmp: vi.fn(async () => null),
    ...parts,
  };
  render(<PdfPropertiesDialog properties={properties} pages={[{ name: PageName.ofObject(3) }]} />);
  return properties;
}

const tab = (name: string) => screen.getByRole('tab', { name });

describe('the Properties tabs', () => {
  it('lists Description, Security, Fonts and Size, reading none until chosen', () => {
    const properties = shown();
    expect(screen.getAllByRole('tab').map((each) => each.textContent)).toEqual([
      'Description',
      'Security',
      'Fonts',
      'Size',
    ]);
    expect(properties.readSecurity).not.toHaveBeenCalled();
    expect(properties.readFonts).not.toHaveBeenCalled();
    expect(properties.readSize).not.toHaveBeenCalled();
  });

  it('keeps Description as typed across another tab, and applies it from there', async () => {
    const properties = shown();
    fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), {
      target: { value: 'Signed' },
    });
    await act(async () => fireEvent.click(tab('Fonts')));
    await act(async () => fireEvent.click(tab('Description')));
    expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Title' }).value).toBe('Signed');
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(properties.apply).toHaveBeenCalledWith(
      expect.objectContaining({ standard: expect.objectContaining({ title: 'Signed' }) }),
      {},
    );
  });

  it('shows Security: protection, permissions, signatures, scripts and what the file wanted', async () => {
    shown();
    await act(async () => fireEvent.click(tab('Security')));
    const panel = screen.getByRole('tabpanel', { name: 'Security' });
    const text = panel.textContent ?? '';
    expect(text).toContain('A password to change its permissions');
    expect(text).toContain('AES 256-bit');
    expect(text).toContain('PrintingNot allowed');
    expect(text).toContain('2 signatures. The Signatures panel checks them.');
    expect(text).toContain('1 script, not run.');
    expect(text).toContain(COPY.kept);
    expect(
      within(panel)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      'This file wanted to start a program (2 times)',
      'This file wanted to run a script (once)',
    ]);
  });

  it('shows Fonts as a table, and the note on fonts not embedded', async () => {
    shown();
    await act(async () => fireEvent.click(tab('Fonts')));
    const panel = screen.getByRole('tabpanel', { name: 'Fonts' });
    const rows = within(panel)
      .getAllByRole('row')
      .slice(1)
      .map((row) => row.textContent);
    expect(rows).toEqual([
      'Arial-BoldMTTrueTypeEmbedded subsetWinAnsiEncoding',
      'HelveticaType 1Not embeddedBuilt-in',
    ]);
    expect(panel.textContent).toContain(COPY.notEmbeddedNote);
  });

  it('shows Size: each part of any bytes, largest first, with its size and share', async () => {
    shown();
    await act(async () => fireEvent.click(tab('Size')));
    const rows = within(screen.getByRole('tabpanel', { name: 'Size' }))
      .getAllByRole('row')
      .slice(1)
      .map((row) => [...row.querySelectorAll('th, td')].map((cell) => cell.textContent));
    expect(rows.map(([part, , share]) => [part, share])).toEqual([
      ['Pictures', '75%'],
      ['Page content', '15%'],
      ['Other', '10%'],
    ]);
  });

  it('says what cannot be read, and a file with no fonts', async () => {
    shown({
      readSecurity: vi.fn(async () => null),
      readFonts: async () => ({ fonts: [], cut: false }),
    });
    await act(async () => fireEvent.click(tab('Security')));
    expect(screen.getByRole('alert').textContent).toBe(COPY.failed);
    await act(async () => fireEvent.click(tab('Fonts')));
    expect(screen.getByText(COPY.noFonts)).toBeTruthy();
  });
});
