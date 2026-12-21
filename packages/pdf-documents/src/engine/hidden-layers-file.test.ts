// redaction-and-protection.md "What each row reads and removes", Hidden PDF layers: a layer off in the default view,
// and a membership of layers judged by its policy or its visibility expression (ISO 32000-2, 8.11.2.2).
import { PdfDict } from '@libpdf/core';
import { describe, expect, it } from 'vitest';
import { rawPdf } from '../testing/fixtures';
import { LAYER_OFF_KEY, flattenLayersOff, markLayersOff } from './hidden-layers-file';
import { openWriter } from './writer';

// Object 4 is the layer "On", shown; object 5 the layer "Off", hidden.
const ON = '4 0 R';
const OFF = '5 0 R';

/** A page whose properties name each membership given, as M0, M1 and on; a page with no layers off where `none`. */
async function membershipsOf(memberships: readonly string[], none = false) {
  const properties = memberships.map((each, at) => `/M${at} ${each}`).join(' ');
  const pdf = await openWriter(
    rawPdf([
      `<< /Type /Catalog /Pages 2 0 R /OCProperties << /OCGs [${ON} ${OFF}] /D << ${none ? '' : `/OFF [${OFF}]`} >> >> >>`,
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] /Resources << /Properties << ${properties} >> >> >>`,
      '<< /Type /OCG /Name (On) >>',
      '<< /Type /OCG /Name (Off) >>',
    ]),
    null,
  );
  return pdf!;
}

/** Which of the memberships given are judged off. */
async function judged(memberships: readonly string[]): Promise<boolean[]> {
  const pdf = await membershipsOf(memberships);
  markLayersOff(pdf);
  const properties = pdf.getPages()[0]!.getResources().get('Properties') as PdfDict;
  return memberships.map((_, at) => {
    const each = properties.get(`M${at}`);
    return each instanceof PdfDict && each.has(LAYER_OFF_KEY);
  });
}

describe('markLayersOff', () => {
  it('judges a membership by its policy over its layers', async () => {
    expect(
      await judged([
        `<< /Type /OCMD /OCGs [${ON} ${OFF}] >>`,
        `<< /Type /OCMD /OCGs ${OFF} >>`,
        `<< /Type /OCMD /OCGs [${ON} ${OFF}] /P /AllOn >>`,
        `<< /Type /OCMD /OCGs [${ON}] /P /AnyOff >>`,
        `<< /Type /OCMD /OCGs [${OFF}] /P /AnyOff >>`,
        `<< /Type /OCMD /OCGs [${ON} ${OFF}] /P /AllOff >>`,
        `<< /Type /OCMD /OCGs [${OFF}] /P /AllOff >>`,
        '<< /Type /OCMD /OCGs [] >>',
      ]),
    ).toEqual([false, true, true, true, false, true, false, false]);
  });

  it('judges a membership by its visibility expression where it has one', async () => {
    expect(
      await judged([
        `<< /Type /OCMD /VE [/And ${ON} ${OFF}] >>`,
        `<< /Type /OCMD /VE [/Or ${ON} ${OFF}] >>`,
        `<< /Type /OCMD /VE [/Not ${OFF}] >>`,
        `<< /Type /OCMD /VE [/Or [/Not ${ON}] ${OFF}] >>`,
        `<< /Type /OCMD /VE [/Xor ${OFF}] >>`,
        '<< /Type /OCMD /VE [/Or] >>',
        '<< /Type /Other >>',
        '42',
      ]),
    ).toEqual([true, false, false, true, false, false, false, false]);
  });

  it('counts the layers off and each membership off once', async () => {
    const pdf = await membershipsOf([
      `<< /Type /OCMD /OCGs ${OFF} >>`,
      `<< /Type /OCMD /OCGs [${ON}] >>`,
      OFF,
    ]);
    expect(markLayersOff(pdf)).toEqual({ count: 2, perPage: [0] });
  });

  it('marks nothing in a file whose layers are all on, and flattening takes every layer away', async () => {
    const pdf = await membershipsOf([OFF], true);
    expect(markLayersOff(pdf)).toEqual({ count: 0, perPage: [0] });
    flattenLayersOff(pdf);
    expect(pdf.getLayers()).toEqual([]);
  });
});
