import { PDF, PdfDict, PdfName, PdfRef, PdfStream } from '@libpdf/core';
import { describe, expect, it } from 'vitest';
import { ResourceLender } from './borrowed-resources';

// saving.md "A page written anew": what draws from a page's resources, given its own.

const form = (content: string, more: Record<string, PdfDict> = {}) =>
  new PdfStream(
    PdfDict.of({ Type: PdfName.of('XObject'), Subtype: PdfName.of('Form'), ...more }),
    new TextEncoder().encode(content),
  );

/** The forms of some resources, and what each names of its own. */
function lentOf(pdf: PDF, resources: PdfDict) {
  const read = (value: unknown) => (value instanceof PdfRef ? pdf.getObject(value) : value);
  return [...(read(resources.get('XObject')) as PdfDict)].map(([name, value]) => {
    const own = read((read(value) as PdfDict).get('Resources'));
    return {
      name: name.value,
      ref: value as PdfRef,
      own:
        own instanceof PdfDict
          ? [...own].flatMap(([category, entries]) =>
              [...(entries as PdfDict)].map(([entry]) => `${category.value}/${entry.value}`),
            )
          : null,
    };
  });
}

describe('ResourceLender', () => {
  const start = () => {
    const pdf = PDF.create();
    const state = pdf.register(PdfDict.of({}));
    return { pdf, state, lender: new ResourceLender(pdf) };
  };

  it('gives a form what it draws with and nothing else', () => {
    const { pdf, state, lender } = start();
    const drawing = pdf.register(form('/G gs f'));
    const lent = lender.lent(
      PdfDict.of({
        XObject: PdfDict.of({ F: drawing }),
        ExtGState: PdfDict.of({ G: state, Unused: state }),
      }),
    );
    expect(lentOf(pdf, lent)[0]!.own).toEqual(['ExtGState/G']);
    // The form as the file has it is as it was.
    expect((pdf.getObject(drawing) as PdfDict).has('Resources')).toBe(false);
  });

  it('answers the same resources where nothing in them borrows', () => {
    const { pdf, state, lender } = start();
    const resources = PdfDict.of({
      XObject: PdfDict.of({
        Plain: pdf.register(form('1 0 0 rg f')),
        Own: pdf.register(form('/G gs f', { Resources: PdfDict.of({}) })),
      }),
      ExtGState: PdfDict.of({ G: state }),
    });
    expect(lender.lent(resources)).toBe(resources);
  });

  it('makes one copy for the pages that lend the same, and another where they do not', () => {
    const { pdf, state, lender } = start();
    const drawing = pdf.register(form('/G gs f'));
    const page = (held: PdfRef) =>
      PdfDict.of({ XObject: PdfDict.of({ F: drawing }), ExtGState: PdfDict.of({ G: held }) });
    const [first] = lentOf(pdf, lender.lent(page(state)));
    const [second] = lentOf(pdf, lender.lent(page(state)));
    const [other] = lentOf(pdf, lender.lent(page(pdf.register(PdfDict.of({})))));
    expect(second!.ref).toBe(first!.ref);
    expect(other!.ref).not.toBe(first!.ref);
  });

  it('tells pages apart by what a form draws through another', () => {
    const { pdf, state, lender } = start();
    const outer = pdf.register(form('/Inner Do'));
    const inner = pdf.register(form('/G gs f'));
    const page = (held: PdfRef) =>
      PdfDict.of({
        XObject: PdfDict.of({ F: outer, Inner: inner }),
        ExtGState: PdfDict.of({ G: held }),
      });
    const [first] = lentOf(pdf, lender.lent(page(state)));
    const [other] = lentOf(pdf, lender.lent(page(pdf.register(PdfDict.of({})))));
    expect(first!.own).toEqual(['XObject/Inner', 'ExtGState/G']);
    expect(other!.ref).not.toBe(first!.ref);
  });

  it('ends where forms draw each other', () => {
    const { pdf, lender } = start();
    const lent = lender.lent(
      PdfDict.of({
        XObject: PdfDict.of({ A: pdf.register(form('/B Do')), B: pdf.register(form('/A Do')) }),
      }),
    );
    expect(lentOf(pdf, lent).map(({ own }) => own?.toSorted())).toEqual([
      ['XObject/A', 'XObject/B'],
      ['XObject/A', 'XObject/B'],
    ]);
  });

  it('takes a form no filter reads to draw nothing', () => {
    const { pdf, state, lender } = start();
    const broken = form('/G gs f');
    broken.set('Filter', PdfName.of('NoSuchFilter'));
    const resources = PdfDict.of({
      XObject: PdfDict.of({ F: pdf.register(broken) }),
      ExtGState: PdfDict.of({ G: state }),
    });
    expect(lender.lent(resources)).toBe(resources);
  });
});
