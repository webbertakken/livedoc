// A text box holding Type 3 text (docs/specs/035-pdf-documents/editing-text.md "Missing glyphs"): its font draws each
// letter as a picture, so the box is replaced only when asked first. Replace sets all of its text in the person's
// Default font, as the Font control sets a family; a box already changed is not asked again. Pure.
import { BoxText, type TextBoxLaidOut } from '@livedoc/pdf-documents';

/** The question asked before a box of Type 3 text opens, naming the family it would be set in. */
export const pdfType3Question = (family: string) => ({
  title: "Replace this text's font?",
  message: `Its font draws each letter as a picture, so it can't be typed in. Replacing sets this text in ${family}; the rest of the page stays as it is.`,
  confirmLabel: 'Replace',
  cancelLabel: 'Cancel',
});

/** Whether opening the box asks first: it holds Type 3 text and has not been changed. */
export const asksType3 = (laid: TextBoxLaidOut, changed: boolean): boolean =>
  laid.drawings === true && !changed;

/** The box's words all set in `family`. */
export const replacedIn = (text: BoxText, family: string): BoxText =>
  BoxText.format(text, 0, BoxText.plain(text).length, { font: family });
