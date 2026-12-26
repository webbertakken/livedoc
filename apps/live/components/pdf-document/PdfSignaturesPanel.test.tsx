// @vitest-environment jsdom
// docs/specs/035-pdf-documents/signing.md "The signatures panel", "Keyboard and accessibility": each signature a row
// of words named by its state, signer and what LiveDoc has not checked; Details discloses the certificate and
// Download certificate; a row past those checked on open is checked when its Details open.
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { FileSignature } from '@livedoc/pdf-documents';
import { downloadBlob } from '@/lib/download-blob';
import type { PdfSignatures } from '@/lib/pdf-document/usePdfSignatures';
import type { PdfVerificationAdding } from '@/lib/pdf-document/usePdfVerificationAdding';
import { PdfSignaturesPanel } from './PdfSignaturesPanel';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
vi.mock('@/lib/download-blob', () => ({ downloadBlob: vi.fn() }));

const ada: FileSignature = {
  encoding: 'ETSI.CAdES.detached',
  time: 'D:20261121140203Z',
  reason: 'I approve',
  covers: 'whole-file',
  signedBytes: 1000,
  certifies: null,
  signer: {
    name: 'Ada Lovelace',
    organisation: 'Analytical Engines',
    issuer: 'Ada Lovelace',
    validFrom: Date.UTC(2026, 0, 1),
    validTo: Date.UTC(2036, 0, 1),
    serial: '1234',
  },
  check: 'intact',
  timeStamp: null,
  verificationInformation: false,
  field: null,
};

const listed = (
  signatures: readonly FileSignature[],
  check = vi.fn(),
  over: Partial<PdfSignatures> = {},
): PdfSignatures => ({
  read: { phase: 'ready', signatures },
  check,
  changes: new Map(),
  readChanges: vi.fn(),
  focused: null,
  focusRow: vi.fn(),
  ...over,
});

const certificate = vi.fn(async (_at: number) => new Uint8Array([48, 1, 2]));

describe('the signatures panel', () => {
  it('says it is checking, that it has none, or that it could not read them', () => {
    const engine = { signatureCertificate: certificate };
    const { rerender } = render(
      <PdfSignaturesPanel
        signatures={{
          read: { phase: 'reading' },
          check: vi.fn(),
          changes: new Map(),
          readChanges: vi.fn(),
          focused: null,
          focusRow: vi.fn(),
        }}
        engine={engine}
      />,
    );
    expect(screen.getByRole('status').textContent).toContain('Checking signatures…');
    rerender(<PdfSignaturesPanel signatures={listed([])} engine={engine} />);
    expect(screen.getByText('This PDF has no certificate signatures.')).toBeTruthy();
    rerender(
      <PdfSignaturesPanel
        signatures={{
          read: { phase: 'failed' },
          check: vi.fn(),
          changes: new Map(),
          readChanges: vi.fn(),
          focused: null,
          focusRow: vi.fn(),
        }}
        engine={engine}
      />,
    );
    expect(screen.getByRole('alert').textContent).toContain('The signatures couldn’t be read.');
  });

  it('names each row by its state, its signer and what LiveDoc has not checked', () => {
    render(
      <PdfSignaturesPanel
        signatures={listed([ada, { ...ada, check: 'changed', signer: null }])}
        engine={{ signatureCertificate: certificate }}
      />,
    );
    const rows = screen.getAllByRole('listitem');
    expect(rows[0]!.getAttribute('aria-label')).toBe(
      'Not changed since it was signed. Signed by Ada Lovelace, Analytical Engines. LiveDoc hasn’t checked who issued this certificate.',
    );
    expect(rows[0]!.textContent).toContain('The whole file');
    expect(rows[0]!.textContent).toContain('Reason: I approve');
    expect(rows[1]!.getAttribute('aria-label')).toBe(
      'The signed content was changed. No signer can be shown. LiveDoc hasn’t checked who issued this certificate.',
    );
  });

  it('discloses the certificate under Details, and downloads it', async () => {
    render(
      <PdfSignaturesPanel
        signatures={listed([ada])}
        engine={{ signatureCertificate: certificate }}
      />,
    );
    const details = screen.getByRole('button', { name: 'Details' });
    expect(details.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('button', { name: 'Download certificate' })).toBeNull();
    fireEvent.click(details);
    expect(details.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText('Serial number 1234')).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Download certificate' }));
    });
    expect(certificate).toHaveBeenCalledWith(0);
    expect(vi.mocked(downloadBlob)).toHaveBeenCalledWith(expect.any(Blob), 'Ada Lovelace.cer');
  });

  it('checks a row not yet checked when its Details open, and no other', () => {
    const check = vi.fn();
    render(
      <PdfSignaturesPanel
        signatures={listed([ada, { ...ada, check: 'not-yet' }], check)}
        engine={{ signatureCertificate: certificate }}
      />,
    );
    const [first, second] = screen.getAllByRole('button', { name: 'Details' });
    fireEvent.click(first!);
    expect(check).not.toHaveBeenCalled();
    fireEvent.click(second!);
    expect(check).toHaveBeenCalledWith(1);
  });

  // signing.md "Its button": Add verification information on a row it is offered for, Adding… meanwhile, every
  // button held while one adds, a refusal under its row; absent where not offered.
  it('offers Add verification information where offered, and says a refusal under its row', () => {
    const add = vi.fn();
    const verification = (over: Partial<PdfVerificationAdding> = {}): PdfVerificationAdding => ({
      offers: (signature) => !signature.verificationInformation,
      adding: null,
      problem: null,
      add,
      ...over,
    });
    const named = { ...ada, signedBytes: 500, verificationInformation: true };
    const panel = (over: Partial<PdfVerificationAdding> = {}) => (
      <PdfSignaturesPanel
        signatures={listed([ada, named])}
        engine={{ signatureCertificate: certificate }}
        verificationAdding={verification(over)}
      />
    );
    const { rerender } = render(panel());
    const buttons = screen.getAllByRole('button', { name: 'Add verification information' });
    expect(buttons).toHaveLength(1);
    fireEvent.click(buttons[0]!);
    expect(add).toHaveBeenCalledWith(ada);
    rerender(panel({ adding: 1000 }));
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Adding…' }).disabled).toBe(true);
    rerender(
      panel({ problem: { signedBytes: 1000, text: 'The issuer gave no revocation data.' } }),
    );
    expect(screen.getByRole('alert').textContent).toBe('The issuer gave no revocation data.');
    rerender(
      <PdfSignaturesPanel
        signatures={listed([ada])}
        engine={{ signatureCertificate: certificate }}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Add verification information' })).toBeNull();
  });

  // "View signed version": every row whose covering can be said; none for one whose range says nothing.
  it('offers View signed version on a row whose covering can be said, and none other', () => {
    const onViewVersion = vi.fn();
    const earlier = { ...ada, covers: 'earlier-state' as const, signedBytes: 600 };
    const unknown = {
      ...ada,
      covers: 'unknown' as const,
      signedBytes: null,
      check: 'unchecked' as const,
    };
    render(
      <PdfSignaturesPanel
        signatures={listed([earlier, unknown])}
        engine={{ signatureCertificate: certificate }}
        onViewVersion={onViewVersion}
      />,
    );
    const views = screen.getAllByRole('button', { name: 'View signed version' });
    expect(views).toHaveLength(1);
    fireEvent.click(views[0]!);
    expect(onViewVersion).toHaveBeenCalledWith(earlier);
  });

  // document-tools.md "Choosing what to compare": Compare with now, beside View signed version, on the same rows.
  it('offers Compare with now on a row whose covering can be said, and none other', () => {
    const onCompareVersion = vi.fn();
    const earlier = { ...ada, covers: 'earlier-state' as const, signedBytes: 600 };
    const unknown = {
      ...ada,
      covers: 'unknown' as const,
      signedBytes: null,
      check: 'unchecked' as const,
    };
    render(
      <PdfSignaturesPanel
        signatures={listed([earlier, unknown])}
        engine={{ signatureCertificate: certificate }}
        onCompareVersion={onCompareVersion}
      />,
    );
    const compares = screen.getAllByRole('button', { name: 'Compare with now' });
    expect(compares).toHaveLength(1);
    fireEvent.click(compares[0]!);
    expect(onCompareVersion).toHaveBeenCalledWith(earlier);
  });

  it('offers no View signed version where the surface shows none', () => {
    render(
      <PdfSignaturesPanel
        signatures={listed([ada])}
        engine={{ signatureCertificate: certificate }}
      />,
    );
    expect(screen.queryByRole('button', { name: 'View signed version' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Compare with now' })).toBeNull();
  });

  // "They are listed under 'The file before later changes'", read as the panel shows the row, the first 20.
  it('lists what changed after a signature, reading the first rows as shown and the rest on Details', () => {
    const earlier = { ...ada, covers: 'earlier-state' as const, signedBytes: 600 };
    const readChanges = vi.fn((_at: number) => {});
    const many = Array.from({ length: 22 }, () => earlier);
    const changes = new Map([
      [
        0,
        {
          phase: 'read' as const,
          changes: {
            marksAdded: [1, 1],
            marksChanged: [],
            marksRemoved: [],
            fieldsFilled: 0,
            signatures: 1,
            pages: false,
            drawn: [],
            verification: false,
            other: false,
          },
        },
      ],
      [1, { phase: 'failed' as const }],
    ]);
    render(
      <PdfSignaturesPanel
        signatures={listed(many, vi.fn(), { changes, readChanges })}
        engine={{ signatureCertificate: certificate }}
      />,
    );
    expect(readChanges.mock.calls.map(([at]) => at)).toEqual(
      Array.from({ length: 20 }, (_, at) => at),
    );
    const rows = screen.getAllByRole('listitem').filter((item) => item.dataset.pdfSignature);
    const first = within(rows[0]!).getByRole('list', { name: 'Changes after this signature' });
    expect(
      within(first)
        .getAllByRole('listitem')
        .map((line) => line.textContent),
    ).toEqual(['2 marks added on page 1', '1 more signature']);
    expect(rows[1]!.textContent).toContain('What changed couldn’t be read.');
    expect(within(rows[2]!).getByRole('status').textContent).toBe('Reading what changed…');
    expect(rows[21]!.textContent).toContain('Open Details to read what changed');
    fireEvent.click(within(rows[21]!).getByRole('button', { name: 'Details' }));
    expect(readChanges).toHaveBeenLastCalledWith(21);
    expect(within(rows[21]!).getByRole('status').textContent).toBe('Reading what changed…');
  });

  it('lists nothing after a signature that covers the whole file', () => {
    const readChanges = vi.fn();
    render(
      <PdfSignaturesPanel
        signatures={listed([ada], vi.fn(), { readChanges })}
        engine={{ signatureCertificate: certificate }}
      />,
    );
    expect(readChanges).not.toHaveBeenCalled();
    expect(screen.queryByText('Reading what changed…')).toBeNull();
  });

  // signing.md "The page button": the row a visible signature's button opened takes focus.
  it('puts focus on the row asked', () => {
    const engine = { signatureCertificate: certificate };
    const { rerender } = render(
      <PdfSignaturesPanel signatures={listed([ada, ada])} engine={engine} />,
    );
    rerender(
      <PdfSignaturesPanel
        signatures={listed([ada, ada], vi.fn(), { focused: { at: 1, n: 1 } })}
        engine={engine}
      />,
    );
    expect(document.activeElement?.getAttribute('data-pdf-signature')).toBe('1');
  });
});
