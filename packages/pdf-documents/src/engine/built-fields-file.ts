// The fields built in Editing, in the file (docs/specs/035-pdf-documents/building-fields.md "In the file"): each made by
// its type with one widget, its box, on its page, before the values are filled; radio buttons sharing a name made as
// one group; a picture field, a button and a signature field written as the standard's own dictionaries. Written as an
// addition, with the writer; the bake's only maker of fields.
import {
  PdfArray,
  PdfDict,
  PdfName,
  PdfNumber,
  PdfStream,
  PdfString,
  rgb,
  type PDF,
  type PdfRef,
  type PDFForm,
  type PDFPage,
} from '@libpdf/core';
import type { BuiltField, BuiltFieldId, BuiltFieldVisibility } from '../built-field';
import type { PageName } from '../page-name';

/** What writing the built fields did; `lost`, those passed over (a name of another type, a page not held). */
export type BuiltFieldsWritten = { readonly count: number; readonly lost: number };

type Pages = ReadonlyMap<PageName, PDFPage>;

/** (default) A built field's look: Helvetica 12, a thin grey border, no fill. */
const FONT_SIZE = 12;
const BORDER = rgb(0.6, 0.6, 0.6);
const BORDER_WIDTH = 1;
const STYLE = { fontSize: FONT_SIZE, borderColor: BORDER, borderWidth: BORDER_WIDTH } as const;

/** The standard date format and keystroke a date field is written with (fields.md "Formats and calculations"). */
const DATE_FORMAT = 'yyyy-mm-dd';

/** The field flag that makes a button a push button (ISO 32000-2, 12.7.5.2.1). */
const PUSH_BUTTON = 1 << 16;
/** A widget's flags (ISO 32000-2, 12.5.3): not shown, printed, not shown on screen. */
const HIDDEN = 2;
const PRINT = 4;
const NO_VIEW = 32;
/** The field flags read-only and required (ISO 32000-2, 12.7.4.1). */
const READ_ONLY = 1;
const REQUIRED = 2;

/** A box's widget flags by its visibility (building-fields.md "In the file"). */
const WIDGET_FLAGS: Readonly<Record<BuiltFieldVisibility, number>> = {
  visible: PRINT,
  hidden: HIDDEN,
  'no-print': 0,
  'print-only': NO_VIEW | PRINT,
};

const widgetFlagsOf = (field: BuiltField): number => WIDGET_FLAGS[field.visibility ?? 'visible'];

/** A field's own flags from its read-only and required, with those it holds already. */
const fieldFlagsOf = (field: BuiltField, held = 0): number =>
  held | (field.readOnly ? READ_ONLY : 0) | (field.required ? REQUIRED : 0);

/**
 * The field's own General properties onto a field made here (building-fields.md "In the file"): its tooltip as `TU`,
 * read-only and required in its flags.
 */
function writeFieldGeneral(dict: PdfDict, field: BuiltField): void {
  if (field.tooltip) dict.set('TU', PdfString.fromString(field.tooltip));
  const flags = fieldFlagsOf(field, dict.getNumber('Ff')?.value ?? 0);
  if (flags !== 0) dict.set('Ff', PdfNumber.of(flags));
}

/** The visibility of the widget a field was just drawn with: its last. */
function setLastWidgetFlags(
  made: { getWidgets(): readonly { dict: PdfDict }[] },
  field: BuiltField,
) {
  made
    .getWidgets()
    .at(-1)
    ?.dict.set('F', PdfNumber.of(widgetFlagsOf(field)));
}
/** A push button's layout that shows its icon alone (ISO 32000-2, 12.5.6.19 `TP`). */
const ICON_ONLY = 1;

const javaScript = (script: string): PdfDict =>
  PdfDict.of({ S: PdfName.of('JavaScript'), JS: PdfString.fromString(script) });

/** The type the file's own field of that name is, as built fields are typed; null where the file has none. */
function typeOfFile(form: PDFForm, name: string): BuiltField['type'] | 'other' | null {
  const field = form.getField(name);
  if (!field) return null;
  if (form.getTextField(name)) return 'text';
  if (form.getCheckbox(name)) return 'tick-box';
  if (form.getRadioGroup(name)) return 'radio';
  if (form.getDropdown(name)) return 'dropdown';
  if (form.getListBox(name)) return 'list';
  return 'other';
}

/** Built types that are one kind of field in the file: a date field is a text field. */
const sameKind = (built: BuiltField['type'], file: ReturnType<typeof typeOfFile>): boolean =>
  file === (built === 'date' ? 'text' : built);

const boxOf = ([left, bottom, right, top]: BuiltField['rect']) => ({
  x: left,
  y: bottom,
  width: right - left,
  height: top - bottom,
});

/** A border drawn as a form, for the widgets the writer draws no appearance for. */
function borderAppearance(
  pdf: PDF,
  [left, bottom, right, top]: BuiltField['rect'],
  words = '',
): PdfRef {
  const width = right - left;
  const height = top - bottom;
  const half = BORDER_WIDTH / 2;
  const lines = [
    `q 0.6 0.6 0.6 RG ${BORDER_WIDTH} w ${half} ${half} ${width - BORDER_WIDTH} ${height - BORDER_WIDTH} re S Q`,
  ];
  if (words) {
    const escaped = words.replace(/[\\()]/g, (c) => `\\${c}`);
    lines.push(
      `BT /Helv ${FONT_SIZE} Tf 0 g 4 ${(height - FONT_SIZE) / 2 + 2} Td (${escaped}) Tj ET`,
    );
  }
  const stream = PdfStream.fromDict(
    {
      Type: PdfName.of('XObject'),
      Subtype: PdfName.of('Form'),
      BBox: new PdfArray([0, 0, width, height].map((n) => PdfNumber.of(n))),
      ...(words
        ? {
            Resources: PdfDict.of({
              Font: PdfDict.of({
                Helv: PdfDict.of({
                  Type: PdfName.of('Font'),
                  Subtype: PdfName.of('Type1'),
                  BaseFont: PdfName.of('Helvetica'),
                }),
              }),
            }),
          }
        : {}),
    },
    new TextEncoder().encode(lines.join('\n')),
  );
  return pdf.register(stream);
}

/** A field the writer makes no maker for: its dictionary with one widget merged in, on its page and in the form. */
function placeOwnField(
  pdf: PDF,
  form: PDFForm,
  page: PDFPage,
  field: BuiltField,
  own: Record<string, unknown>,
  words = '',
): void {
  const widget = PdfDict.of({
    Type: PdfName.of('Annot'),
    Subtype: PdfName.of('Widget'),
    T: PdfString.fromString(field.name),
    Rect: new PdfArray(field.rect.map((n) => PdfNumber.of(n))),
    P: page.ref,
    F: PdfNumber.of(widgetFlagsOf(field)),
    AP: PdfDict.of({ N: borderAppearance(pdf, field.rect, words) }),
    ...(own as Record<string, never>),
  });
  writeFieldGeneral(widget, field);
  const ref = pdf.register(widget);
  const list = page.dict.getArray('Annots');
  if (list) list.push(ref);
  else page.dict.set('Annots', PdfArray.of(ref));
  form.acroForm().addField(ref);
}

/** Words a button shows: what it does (default). */
const buttonWords = (field: Extract<BuiltField, { type: 'button' }>): string =>
  field.action === 'reset' ? 'Reset fields' : 'Go to page';

/**
 * Writes the fields built (building-fields.md "In the file"), on the pages written by name; null where none was
 * built. Radio buttons sharing a name are made as one group with every option.
 */
export function writeBuiltFields(
  pdf: PDF,
  pages: Pages,
  fields: ReadonlyMap<BuiltFieldId, BuiltField>,
): BuiltFieldsWritten | null {
  if (fields.size === 0) return null;
  const form = pdf.getOrCreateForm();
  let count = 0;
  let lost = 0;
  const radios = new Map<string, Extract<BuiltField, { type: 'radio' }>[]>();
  // The fields this writer makes whole: a name made once.
  const ownMade = new Set<string>();
  // The fields drawn by the writer's makers that the file had none of, by name: their General is written.
  const madeHere = new Map<string, { acroField(): PdfDict }>();
  const general = (name: string, made: { acroField(): PdfDict }, file: unknown) => {
    if (file === null && !madeHere.has(name)) madeHere.set(name, made);
  };
  const lastOf = new Map<string, BuiltField>();
  for (const field of fields.values()) {
    const page = pages.get(field.page);
    const file = typeOfFile(form, field.name);
    const own = field.type === 'signature' || field.type === 'picture' || field.type === 'button';
    if (
      !page ||
      (file !== null && !sameKind(field.type, file)) ||
      (own && ownMade.has(field.name))
    ) {
      lost += 1;
      continue;
    }
    const box = boxOf(field.rect);
    switch (field.type) {
      case 'text':
      case 'date': {
        const made = form.getTextField(field.name) ?? form.createTextField(field.name, STYLE);
        if (field.type === 'date' && file === null)
          made.acroField().set(
            'AA',
            PdfDict.of({
              F: javaScript(`AFDate_FormatEx("${DATE_FORMAT}");`),
              K: javaScript(`AFDate_KeystrokeEx("${DATE_FORMAT}");`),
            }),
          );
        page.drawField(made, box);
        setLastWidgetFlags(made, field);
        general(field.name, made, file);
        break;
      }
      case 'tick-box': {
        const made =
          form.getCheckbox(field.name) ??
          form.createCheckbox(field.name, { ...STYLE, onValue: field.option });
        page.drawField(made, box);
        setLastWidgetFlags(made, field);
        general(field.name, made, file);
        break;
      }
      case 'dropdown': {
        const made =
          form.getDropdown(field.name) ??
          form.createDropdown(field.name, { ...STYLE, options: [...field.options] });
        page.drawField(made, box);
        setLastWidgetFlags(made, field);
        general(field.name, made, file);
        break;
      }
      case 'list': {
        const made =
          form.getListBox(field.name) ??
          form.createListbox(field.name, { ...STYLE, options: [...field.options] });
        page.drawField(made, box);
        setLastWidgetFlags(made, field);
        general(field.name, made, file);
        break;
      }
      case 'radio': {
        const group = radios.get(field.name);
        if (group) group.push(field);
        else radios.set(field.name, [field]);
        continue;
      }
      case 'signature':
        placeOwnField(pdf, form, page, field, { FT: PdfName.of('Sig') });
        break;
      case 'picture':
        placeOwnField(pdf, form, page, field, {
          FT: PdfName.of('Btn'),
          Ff: PdfNumber.of(PUSH_BUTTON),
          MK: PdfDict.of({ TP: PdfNumber.of(ICON_ONLY) }),
          A: javaScript('event.target.buttonImportIcon();'),
        });
        break;
      case 'button': {
        const to = field.action === 'reset' ? null : pages.get(field.action.page);
        placeOwnField(
          pdf,
          form,
          page,
          field,
          {
            FT: PdfName.of('Btn'),
            Ff: PdfNumber.of(PUSH_BUTTON),
            A: to
              ? PdfDict.of({
                  S: PdfName.of('GoTo'),
                  D: new PdfArray([to.ref, PdfName.of('Fit')]),
                })
              : PdfDict.of({ S: PdfName.of('ResetForm') }),
          },
          buttonWords(field),
        );
        break;
      }
    }
    if (own) ownMade.add(field.name);
    lastOf.set(field.name, field);
    count += 1;
  }
  for (const [name, buttons] of radios) {
    const options = [...new Set(buttons.map(({ option }) => option))];
    const held = form.getRadioGroup(name);
    const group = held ?? form.createRadioGroup(name, { ...STYLE, options });
    if (!held) general(name, group, null);
    for (const button of buttons) {
      try {
        pageOf(pages, button).drawField(group, { ...boxOf(button.rect), option: button.option });
        setLastWidgetFlags(group, button);
        lastOf.set(name, button);
        count += 1;
      } catch {
        // The file's own group of that name holds no such option.
        lost += 1;
      }
    }
  }
  // A field's own properties are its boxes' alike (the surface keeps them so): the last box built of it says.
  for (const [name, made] of madeHere) writeFieldGeneral(made.acroField(), lastOf.get(name)!);
  return { count, lost };
}

const pageOf = (pages: Pages, field: BuiltField): PDFPage => pages.get(field.page)!;
