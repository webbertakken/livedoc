// What Reduce file size does (docs/specs/035-pdf-documents/document-tools.md "Reducing file size", "Advanced"): each
// preset a set of settings, Advanced the person's own, checked before it runs. Pure: the dialog and the engine share it.
import {
  PDF_REDUCE_BALANCED_DPI,
  PDF_REDUCE_JPEG_HIGH,
  PDF_REDUCE_JPEG_LOW,
  PDF_REDUCE_JPEG_MEDIUM,
  PDF_REDUCE_MAX_DPI,
  PDF_REDUCE_MIN_DPI,
  PDF_REDUCE_MONO_DPI,
  PDF_REDUCE_SMALLEST_DPI,
} from './limits';

/** A preset of Reduce file size; Advanced is the person's own settings. */
export type ReducePreset = 'light' | 'balanced' | 'smallest' | 'advanced';

/** A JPEG quality as Advanced names it. */
export type ReduceQuality = 'high' | 'medium' | 'low';

/** Pictures of one kind: the resolution they are downsampled to, null to leave them as they are, and the quality. */
export type ReducePictures = { readonly dpi: number | null; readonly quality: ReduceQuality };

/** What is taken away. */
export type ReduceDiscards = {
  readonly thumbnails: boolean;
  readonly privateData: boolean;
  readonly destinations: boolean;
  readonly bookmarks: boolean;
  readonly embeddedFiles: boolean;
  readonly scripts: boolean;
  readonly tags: boolean;
};

export type ReduceSettings = {
  readonly preset: ReducePreset;
  readonly colour: ReducePictures;
  readonly grey: ReducePictures;
  /** Black and white pictures' resolution; null to leave them as they are. */
  readonly mono: number | null;
  readonly subsetFonts: boolean;
  readonly unembedStandardFonts: boolean;
  readonly discard: ReduceDiscards;
};

export const REDUCE_QUALITIES: Readonly<Record<ReduceQuality, number>> = {
  high: PDF_REDUCE_JPEG_HIGH,
  medium: PDF_REDUCE_JPEG_MEDIUM,
  low: PDF_REDUCE_JPEG_LOW,
};

const NOTHING: ReduceDiscards = {
  thumbnails: false,
  privateData: false,
  destinations: false,
  bookmarks: false,
  embeddedFiles: false,
  scripts: false,
  tags: false,
};

const LEFT: ReducePictures = { dpi: null, quality: 'high' };
const BALANCED: ReducePictures = { dpi: PDF_REDUCE_BALANCED_DPI, quality: 'high' };
const SMALLEST: ReducePictures = { dpi: PDF_REDUCE_SMALLEST_DPI, quality: 'medium' };

/** Each preset's settings; Advanced starts from Balanced's, black and white at its own resolution unticked. */
export const REDUCE_PRESET_SETTINGS: Readonly<Record<ReducePreset, ReduceSettings>> = {
  light: {
    preset: 'light',
    colour: LEFT,
    grey: LEFT,
    mono: null,
    subsetFonts: false,
    unembedStandardFonts: false,
    discard: NOTHING,
  },
  balanced: {
    preset: 'balanced',
    colour: BALANCED,
    grey: BALANCED,
    mono: null,
    subsetFonts: false,
    unembedStandardFonts: false,
    discard: NOTHING,
  },
  smallest: {
    preset: 'smallest',
    colour: SMALLEST,
    grey: SMALLEST,
    mono: null,
    subsetFonts: true,
    unembedStandardFonts: false,
    discard: { ...NOTHING, thumbnails: true, privateData: true, destinations: true },
  },
  advanced: {
    preset: 'advanced',
    colour: BALANCED,
    grey: BALANCED,
    mono: null,
    subsetFonts: false,
    unembedStandardFonts: false,
    discard: NOTHING,
  },
};

/** Advanced's black and white resolution until changed. */
export const REDUCE_MONO_DPI = PDF_REDUCE_MONO_DPI;

/** Whether a resolution is one Advanced takes: a whole number from the least to the most. */
export const reduceDpiTaken = (dpi: number): boolean =>
  Number.isInteger(dpi) && dpi >= PDF_REDUCE_MIN_DPI && dpi <= PDF_REDUCE_MAX_DPI;

/** Settings as the engine is handed them: every resolution taken, else null. */
export function reduceSettingsChecked(settings: ReduceSettings): ReduceSettings | null {
  const dpis = [settings.colour.dpi, settings.grey.dpi, settings.mono].filter(
    (dpi): dpi is number => dpi !== null,
  );
  return dpis.every(reduceDpiTaken) ? settings : null;
}
