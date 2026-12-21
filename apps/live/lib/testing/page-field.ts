// A field as a page reads it (docs/specs/035-pdf-documents/fields.md), for tests: an empty text field unless told.
import { FieldBehaviour, type PageField } from '@livedoc/pdf-documents';

export const pageField = (over: Partial<PageField> & Pick<PageField, 'name'>): PageField => ({
  type: 'text',
  rect: [0, 0, 10, 10],
  value: '',
  on: null,
  onValue: '',
  options: [],
  label: '',
  readOnly: false,
  required: false,
  hidden: false,
  visibility: 'visible',
  id: null,
  multiline: false,
  comb: false,
  maxLength: 0,
  password: false,
  severalChoices: false,
  signed: false,
  ownValue: false,
  behaviour: FieldBehaviour.none(),
  ...over,
});
