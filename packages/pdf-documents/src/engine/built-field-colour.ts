// A built field's colours as the file writes them (docs/specs/035-pdf-documents/building-fields.md "In the file"):
// `#rrggbb` as the parts of an RGB colour, each 0 to 1.
import { rgb, type Color } from '@libpdf/core';

/** The parts of a `#rrggbb` colour, each 0 to 1. */
export const colourParts = (colour: string): [number, number, number] => [
  parseInt(colour.slice(1, 3), 16) / 255,
  parseInt(colour.slice(3, 5), 16) / 255,
  parseInt(colour.slice(5, 7), 16) / 255,
];

/** A colour as the writer's makers take it. */
export const colourOf = (colour: string): Color => rgb(...colourParts(colour));

/** A colour's parts as content operands, rounded to three places. */
export const colourOperands = (colour: string): string =>
  colourParts(colour)
    .map((part) => Number(part.toFixed(3)))
    .join(' ');
