// A field of a file's interactive form, as read (docs/specs/035-pdf-documents/fields.md "What a file's fields are"):
// one place a field shows on a page, with what the file says of the field. A field may show in several places; all
// carry its one full name.
import type { BuiltFieldVisibility } from './built-field';
import type { FieldBehaviour } from './field-scripts';

export type PdfFieldType =
  'text' | 'tick-box' | 'radio' | 'dropdown' | 'list' | 'picture' | 'button' | 'signature';

export type FieldOption = { readonly label: string; readonly chosen: boolean };

export type PageField = {
  /**
   * This place's name: its widget's object number, `o:<n>` (building-fields.md "A field of the file"); null where the
   * reader names none, or where it is a field built here written into the file shown.
   */
  readonly id: string | null;
  /** The field's full name in the file's field tree ("applicant.address.city"). */
  readonly name: string;
  readonly type: PdfFieldType;
  /** This place's box in page space: left, bottom, right, top. */
  readonly rect: readonly [number, number, number, number];
  /** The field's value as text; always empty for a password field, a button and a signature field. */
  readonly value: string;
  /** Whether this tick box or radio button is on; null for every other type. */
  readonly on: boolean | null;
  /** What this tick box or radio button stands for when on; empty for every other type. */
  readonly onValue: string;
  /** A dropdown's or a list's options, in the file's order. */
  readonly options: readonly FieldOption[];
  /** The label the file gives the field for people; empty where it gives none. */
  readonly label: string;
  readonly readOnly: boolean;
  readonly required: boolean;
  /** Not shown, as the file says. */
  readonly hidden: boolean;
  /** Whether this place shows and prints, as its widget's flags say (building-fields.md "Properties": Visibility). */
  readonly visibility: BuiltFieldVisibility;
  readonly multiline: boolean;
  /** A text field that shows one character a box, to its length. */
  readonly comb: boolean;
  /** The most characters a text field takes; 0 where the file gives no length. */
  readonly maxLength: number;
  readonly password: boolean;
  /**
   * A signature field that holds a signature (signing.md "Choosing the place"), read where the field is its own widget
   * (a field with its widget apart reads false); false for every other type.
   */
  readonly signed: boolean;
  /** A list that takes several options. */
  readonly severalChoices: boolean;
  /** A dropdown that takes a value of one's own. */
  readonly ownValue: boolean;
  /** Its format, check, range and calculation as LiveDoc reads its scripts (fields.md "Formats and calculations"). */
  readonly behaviour: FieldBehaviour;
};
