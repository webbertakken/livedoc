// The fields built in Editing, in the file (docs/specs/035-pdf-documents/building-fields.md "In the file"): each made by
// its type with one widget, its box, on its page, before the values are filled; radio buttons sharing a name made as
// one group; a picture field, a button and a signature field written as the standard's own dictionaries. Written as an
// addition, with the writer; the bake's only maker of fields.
import {
  PdfArray,
  PdfDict,
  PdfName,
  PdfNumber,
  PdfRef,
  PdfString,
  type PDF,
  type PDFForm,
  type PDFPage,
} from '@libpdf/core';
import {
  BuiltFields,
  type BuiltField,
  type BuiltFieldId,
  type BuiltFieldVisibility,
} from '../built-field';
import { BuiltFieldCalculations } from '../built-field-calculation';
import { BuiltFieldFormats } from '../built-field-format';
import type { BuiltFieldGlyph } from '../built-field-option-properties';
import { makerStyleOf, ownAppearance, ownLookKeys } from './built-field-appearance';
import { defaultAppearanceOf, fontResource } from './built-field-font';
import {
  makerChoiceOptionsOf,
  makerListOptionsOf,
  writeOwnChoiceOptions,
} from './built-field-choice-options';
import { makerTextOptionsOf, writeOwnTextOptions } from './built-field-text-options';
import type { PageName } from '../page-name';

/** What writing the built fields did; `lost`, those passed over (a name of another type, a page not held). */
export type BuiltFieldsWritten = { readonly count: number; readonly lost: number };

type Pages = ReadonlyMap<PageName, PDFPage>;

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
/** The writer's working keys of a field it made, which the file never keeps (building-fields.md "In the file"). */
const WORKING_KEYS = ['_BG', '_BC', '_BW', '_BS', '_R', '_CA', '_Symbol', '_OnValue'] as const;

/** Each glyph's ZapfDingbats character, as Acrobat writes it in `MK` `CA`. */
const GLYPH_CHARACTERS: Readonly<Record<BuiltFieldGlyph, string>> = {
  tick: '4',
  cross: '8',
  circle: 'l',
  square: 'n',
  diamond: 'u',
  star: 'H',
};

/**
 * A field the writer made: its words' font in the form's `DR` and its `DA` naming it, before any box is drawn, so
 * every appearance is drawn in it.
 */
function madeWithFont<T extends { acroField(): PdfDict }>(
  pdf: PDF,
  form: PDFForm,
  field: BuiltField,
  made: T,
): T {
  const look = BuiltFields.look(field);
  fontResource(pdf, form, look.font);
  made.acroField().set('DA', PdfString.fromString(defaultAppearanceOf(look)));
  // A tick box's and a radio button's glyph, which the writer puts in each box's `MK` `CA` and draws.
  if (field.type === 'tick-box' || field.type === 'radio')
    made
      .acroField()
      .set(
        '_CA',
        PdfString.fromString(GLYPH_CHARACTERS[BuiltFields.optionProperties(field).glyph]),
      );
  return made;
}

/** A field calculated, added at the end of the form's calculation order (ISO 32000-2, 12.7.3 `CO`). */
function calculatedLast(pdf: PDF, ref: PdfRef): void {
  const held = pdf.getCatalog().get('AcroForm');
  const form = held instanceof PdfRef ? pdf.getObject(held) : held;
  if (!(form instanceof PdfDict)) return;
  const listed = form.get('CO');
  const order = listed instanceof PdfRef ? pdf.getObject(listed) : listed;
  if (order instanceof PdfArray) order.push(ref);
  else form.set('CO', PdfArray.of(ref));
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

/** A field the writer makes no maker for: its dictionary with one widget merged in, on its page and in the form. */
function placeOwnField(
  pdf: PDF,
  form: PDFForm,
  page: PDFPage,
  field: BuiltField,
  own: Record<string, unknown>,
  words = '',
  // Entries of the box's `MK` beside its look's: a picture field's icon layout.
  marks: Record<string, PdfNumber> = {},
): void {
  const font = words ? fontResource(pdf, form, BuiltFields.look(field).font) : null;
  const widget = PdfDict.of({
    Type: PdfName.of('Annot'),
    Subtype: PdfName.of('Widget'),
    T: PdfString.fromString(field.name),
    Rect: new PdfArray(field.rect.map((n) => PdfNumber.of(n))),
    P: page.ref,
    F: PdfNumber.of(widgetFlagsOf(field)),
    AP: PdfDict.of({ N: ownAppearance(pdf, field, font ? { text: words, font } : undefined) }),
    ...ownLookKeys(field, { ...marks, ...(words ? { CA: PdfString.fromString(words) } : {}) }),
    ...(own as Record<string, never>),
  });
  writeFieldGeneral(widget, field);
  const ref = pdf.register(widget);
  const list = page.dict.getArray('Annots');
  if (list) list.push(ref);
  else page.dict.set('Annots', PdfArray.of(ref));
  form.acroForm().addField(ref);
}

/** Words a button shows: its label, else what it does (default). */
const buttonWords = (field: Extract<BuiltField, { type: 'button' }>): string =>
  BuiltFields.optionProperties(field).label ||
  (field.action === 'reset' ? 'Reset fields' : 'Go to page');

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
        const made =
          form.getTextField(field.name) ??
          madeWithFont(
            pdf,
            form,
            field,
            form.createTextField(field.name, {
              ...makerStyleOf(field),
              ...makerTextOptionsOf(field),
            }),
          );
        if (file === null && !madeHere.has(field.name)) {
          writeOwnTextOptions(made.acroField(), field);
          // A date field's pattern, or a text field's Format, as its format and keystroke actions.
          const scripts =
            field.type === 'date'
              ? BuiltFieldFormats.dateScripts(BuiltFields.datePattern(field))
              : field.format
                ? BuiltFieldFormats.scripts(field.format)
                : null;
          // A text field's Validate and Calculate beside its Format; a field calculated joins the form's order.
          const actions = {
            ...(scripts ? { F: javaScript(scripts.format), K: javaScript(scripts.keystroke) } : {}),
            ...(field.range
              ? { V: javaScript(BuiltFieldCalculations.rangeScript(field.range)) }
              : {}),
            ...(field.calculation
              ? { C: javaScript(BuiltFieldCalculations.calculationScript(field.calculation)) }
              : {}),
          };
          if (Object.keys(actions).length > 0) made.acroField().set('AA', PdfDict.of(actions));
          const ref = made.getRef();
          if (field.calculation && ref) calculatedLast(pdf, ref);
        }
        page.drawField(made, box);
        setLastWidgetFlags(made, field);
        general(field.name, made, file);
        break;
      }
      case 'tick-box': {
        const made =
          form.getCheckbox(field.name) ??
          madeWithFont(
            pdf,
            form,
            field,
            form.createCheckbox(field.name, {
              ...makerStyleOf(field),
              onValue: field.option,
              defaultChecked: BuiltFields.optionProperties(field).ticked,
            }),
          );
        page.drawField(made, box);
        setLastWidgetFlags(made, field);
        general(field.name, made, file);
        break;
      }
      case 'dropdown': {
        const made =
          form.getDropdown(field.name) ??
          madeWithFont(
            pdf,
            form,
            field,
            form.createDropdown(field.name, {
              ...makerStyleOf(field),
              ...makerChoiceOptionsOf(field),
            }),
          );
        if (file === null && !madeHere.has(field.name))
          writeOwnChoiceOptions(made.acroField(), field);
        page.drawField(made, box);
        setLastWidgetFlags(made, field);
        general(field.name, made, file);
        break;
      }
      case 'list': {
        const made =
          form.getListBox(field.name) ??
          madeWithFont(
            pdf,
            form,
            field,
            form.createListbox(field.name, {
              ...makerStyleOf(field),
              ...makerListOptionsOf(field),
            }),
          );
        if (file === null && !madeHere.has(field.name))
          writeOwnChoiceOptions(made.acroField(), field);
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
        placeOwnField(
          pdf,
          form,
          page,
          field,
          {
            FT: PdfName.of('Btn'),
            Ff: PdfNumber.of(PUSH_BUTTON),
            A: javaScript('event.target.buttonImportIcon();'),
          },
          '',
          { TP: PdfNumber.of(ICON_ONLY) },
        );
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
            // A button going to a page no longer held goes nowhere.
            ...(to
              ? {
                  A: PdfDict.of({
                    S: PdfName.of('GoTo'),
                    D: new PdfArray([to.ref, PdfName.of('Fit')]),
                  }),
                }
              : field.action === 'reset'
                ? { A: PdfDict.of({ S: PdfName.of('ResetForm') }) }
                : {}),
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
    // The button chosen by default is the group's one: the last built, where more than one says so.
    const chosen = buttons.findLast((button) => BuiltFields.optionProperties(button).ticked);
    const held = form.getRadioGroup(name);
    const group =
      held ??
      madeWithFont(
        pdf,
        form,
        buttons[0]!,
        form.createRadioGroup(name, {
          ...makerStyleOf(buttons[0]!),
          options,
          ...(chosen ? { defaultValue: chosen.option } : {}),
        }),
      );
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
  for (const [name, made] of madeHere) {
    const dict = made.acroField();
    writeFieldGeneral(dict, lastOf.get(name)!);
    for (const key of WORKING_KEYS) dict.delete(key);
  }
  return { count, lost };
}

const pageOf = (pages: Pages, field: BuiltField): PDFPage => pages.get(field.page)!;
