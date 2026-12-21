// Reduce file size's Advanced (docs/specs/035-pdf-documents/document-tools.md "Advanced"): its choices' words, and
// what each removal loses. Pure.
import {
  PDF_REDUCE_MAX_DPI,
  PDF_REDUCE_MIN_DPI,
  type ReduceDiscards,
  type ReduceQuality,
} from '@livedoc/pdf-documents';

export const REDUCE_ADVANCED_COPY = {
  colour: 'Colour pictures',
  grey: 'Grey pictures',
  mono: 'Black and white pictures',
  downsample: 'Downsample to',
  dpi: 'dpi',
  quality: 'Quality',
  fonts: 'Fonts',
  subset: 'Cut fonts embedded whole to the letters used',
  unembed: 'Stop embedding fonts every reader has',
  remove: 'Remove',
  dpiRange: `Between ${PDF_REDUCE_MIN_DPI} and ${PDF_REDUCE_MAX_DPI} dpi.`,
} as const;

export const REDUCE_QUALITY_WORDS: Readonly<Record<ReduceQuality, string>> = {
  high: 'High',
  medium: 'Medium',
  low: 'Low',
};

/** Each removal, in the order listed, with what it loses; Tags' line a warning once ticked. */
export const REDUCE_REMOVALS: readonly {
  readonly key: keyof ReduceDiscards;
  readonly name: string;
  readonly loses: string;
  readonly warns?: true;
}[] = [
  { key: 'thumbnails', name: 'Thumbnails', loses: 'Readers draw their own.' },
  {
    key: 'privateData',
    name: "Other programs' private data",
    loses: 'Other programs lose what they kept to edit this PDF again.',
  },
  {
    key: 'destinations',
    name: 'Unused named destinations',
    loses: 'Links from other files to a place in this one may stop working.',
  },
  { key: 'bookmarks', name: 'Bookmarks', loses: 'Readers show no bookmarks.' },
  {
    key: 'embeddedFiles',
    name: 'Embedded files',
    loses: 'Files carried inside the PDF are gone. Pinned files stay with their marks.',
  },
  {
    key: 'scripts',
    name: 'Form scripts',
    loses: 'Fields stop calculating, formatting and checking what is typed.',
  },
  {
    key: 'tags',
    name: 'Tags',
    loses:
      'Screen readers lose the reading order, headings and descriptions. Keep them for anyone who reads by ear.',
    warns: true,
  },
];
