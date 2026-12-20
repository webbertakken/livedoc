// The background dialog's words and fields (docs/specs/035-pdf-documents/document-tools.md "A background"): a
// background as the dialog shows it, its source chosen among a colour, a picture and a page of a PDF, its place as a
// watermark's; and the background those fields make, or the problem with them. Pure: the dialog shows what this
// answers.
import { Background, type BackgroundSet } from '@livedoc/pdf-documents';
import {
  placingFieldsOf,
  placingRead,
  sheetSourceRead,
  type PdfPlacingForm,
  type PdfSheetSourceForm,
} from './pdf-watermark';

/** What a background draws, as the dialog offers it. */
export const PDF_BACKGROUND_SOURCES = ['colour', 'picture', 'page'] as const;
export type PdfBackgroundSource = (typeof PDF_BACKGROUND_SOURCES)[number];

/** The dialog's fields, each as it was typed. */
export type PdfBackgroundForm = PdfPlacingForm &
  PdfSheetSourceForm & {
    readonly source: PdfBackgroundSource;
    readonly colour: string;
  };

/** What the dialog's fields make: a background, or what is wrong with them. */
export type PdfBackgroundRead =
  | { readonly ok: true; readonly set: BackgroundSet }
  | { readonly ok: false; readonly problem: string };

export const PdfBackgroundCopy = {
  addTitle: 'Add background',
  updateTitle: 'Update background',
  removeTitle: 'Remove background',
  add: 'Add',
  update: 'Update',
  remove: 'Remove',
  replace: 'Replace',
  all: 'All',
  source: 'Source',
  sources: {
    colour: 'Colour',
    picture: 'A picture',
    page: 'A page of a PDF',
  } satisfies Record<PdfBackgroundSource, string>,
  colour: 'Colour',
  chooseUpdate: 'Which background to update?',
  chooseRemove: 'Which background to remove?',
  others: 'Added by another program',
  replaceNote: 'This replaces the background another program added.',
  tooMany: 'This PDF already has a background. Update it instead.',
  added: 'Background added.',
  updated: 'Background updated.',
  replaced: 'Background replaced.',
  removed: (count: number) =>
    count === 1 ? 'Background removed.' : `${count} backgrounds removed.`,
  /** The preview's text equal: what the background draws on the page in view. */
  draws: (named: string) => `Background: ${named}`,
} as const;

const sourceOf = (set: BackgroundSet): PdfBackgroundSource =>
  'picture' in set ? 'picture' : 'file' in set ? 'page' : 'colour';

export const PdfBackgroundForm = {
  /** The fields of a background: an update's, or a new one's from the defaults; a source not chosen at its own. */
  of: (set: BackgroundSet | null): PdfBackgroundForm => {
    const defaults = Background.defaults();
    const own = set ?? { ...defaults, added: 0 };
    const scale = 'scale' in own ? own.scale : { percent: 100, relative: true };
    return {
      source: sourceOf(own),
      colour: 'colour' in own ? own.colour : defaults.colour,
      picture: 'picture' in own ? { picture: own.picture, name: own.name } : null,
      file: 'file' in own ? { key: own.file, name: own.name, pages: 0 } : null,
      page: 'file' in own ? String(own.index + 1) : '1',
      scale: String(scale.percent),
      relative: scale.relative === true,
      ...placingFieldsOf(own),
    };
  },
  /** Whether the fields hold their source: a colour always, a picture or page once its file is chosen. */
  isComplete: (form: PdfBackgroundForm): boolean =>
    form.source === 'colour' || (form.source === 'picture' ? form.picture : form.file) !== null,
  /** The background the fields make on a document of `pages` pages, first added at `added`; or the first problem. */
  read: (form: PdfBackgroundForm, pages: number, added: number): PdfBackgroundRead => {
    const source =
      form.source === 'colour'
        ? { source: { colour: form.colour.toLowerCase() } }
        : sheetSourceRead(form);
    if ('problem' in source) return { ok: false, problem: source.problem };
    const placing = placingRead(form, pages);
    if ('problem' in placing) return { ok: false, problem: placing.problem };
    // A colour fills the page: its turn and place are not asked of it.
    const own =
      form.source === 'colour' ? { ...placing.placing, turn: 0, offset: [0, 0] } : placing.placing;
    const set = Background.parse({ ...source.source, ...own, added });
    // Every field is checked above; a background still refused is one with no file, which Add is dimmed for.
    return set ? { ok: true, set } : { ok: false, problem: '' };
  },
} as const;
