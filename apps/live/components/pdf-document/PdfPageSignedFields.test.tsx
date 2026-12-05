// @vitest-environment jsdom
// docs/specs/035-pdf-documents/signing.md "The page button": over each signed signature field the page shows, a
// button named by its signer, time and state that opens its row; a press is its own only with Select in hand; a field no
// signature matches opens the panel alone; nothing where the file has no signatures.
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { FileSignature, PageField, PageMatrix } from '@livedoc/pdf-documents';
import { PdfSignedFieldsContext, type PdfSignedFields } from '@/lib/pdf-document/pdf-signed-fields';
import { PdfPageSignedFields } from './PdfPageSignedFields';

const UPRIGHT: PageMatrix = [1, 0, 0, -1, 0, 792];
const field = (name: string, over: Partial<PageField> = {}): PageField =>
  ({
    name,
    label: '',
    type: 'signature',
    rect: [72, 600, 252, 654],
    signed: true,
    hidden: false,
    ...over,
  }) as PageField;
const signature = {
  encoding: 'ETSI.CAdES.detached',
  time: '',
  reason: '',
  covers: 'whole-file',
  signedBytes: 100,
  certifies: null,
  signer: null,
  check: 'intact',
  timeStamp: null,
  verificationInformation: false,
  field: 'Signature_1',
} satisfies FileSignature;

function shown(fields: PageField[], signed: PdfSignedFields | null, pressable = true) {
  const onPointerDown = vi.fn();
  render(
    <PdfSignedFieldsContext.Provider value={signed}>
      <div onPointerDown={onPointerDown}>
        <PdfPageSignedFields
          matrix={UPRIGHT}
          width={612}
          height={792}
          fields={fields}
          pressable={pressable}
        />
      </div>
    </PdfSignedFieldsContext.Provider>,
  );
  return onPointerDown;
}

describe('a page’s visible signatures', () => {
  it('are buttons named by their signature, opening its row and starting nothing on the page', () => {
    const open = vi.fn();
    const onPointerDown = shown(
      [
        field('Signature_1'),
        field('Other', { label: 'Tenant' }),
        field('Empty', { signed: false }),
        field('Gone', { hidden: true }),
        field('Text', { type: 'text', signed: false }),
      ],
      { signatures: [signature], open },
    );
    const buttons = screen.getAllByRole('button');
    expect(buttons.map((button) => button.getAttribute('aria-label'))).toEqual([
      'No signer can be shown: Not changed since it was signed',
      'Signed field Tenant',
    ]);
    fireEvent.pointerDown(buttons[0]!);
    expect(onPointerDown).not.toHaveBeenCalled();
    fireEvent.click(buttons[0]!);
    expect(open).toHaveBeenLastCalledWith(0);
    fireEvent.click(buttons[1]!);
    expect(open).toHaveBeenLastCalledWith(null);
  });

  it('let a press through to the page with another tool in hand', () => {
    shown([field('Signature_1')], { signatures: [signature], open: vi.fn() }, false);
    expect(screen.getByRole('button').className).toContain('pointer-events-none');
  });

  it('are none where the file has no signatures', () => {
    shown([field('Signature_1')], null);
    expect(screen.queryByRole('button')).toBeNull();
  });
});
