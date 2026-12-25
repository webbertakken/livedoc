// The one way a picture's own bytes go into a PDF (docs/specs/035-pdf-documents/objects.md "Pictures"): a JPEG with its
// picture alone (docs/specs/009-elements/images.md "What a stored picture holds"), so what a photo says of where it was
// taken never goes into a file somebody sends on, whichever door its bytes came in by. A PNG is decoded and packed anew,
// so nothing but its pixels goes in.
import type { PDF, PDFImage } from "@libpdf/core";
import { strippedJpeg } from "@livedoc/api-schema";
import type { StampPictureType } from "../custom-stamp";

/** The bytes to put into a file for a picture; the bytes as they are where they hold no picture that can be read. */
export const pictureBytesForFile = (type: StampPictureType, bytes: Uint8Array): Uint8Array =>
  type === "jpeg" ? (strippedJpeg(bytes) ?? bytes) : bytes;

/** The picture as an image of the file. Throws where the writer refuses it. */
export const embedPicture = (pdf: PDF, type: StampPictureType, bytes: Uint8Array): PDFImage => {
  const own = pictureBytesForFile(type, bytes);
  return type === "jpeg" ? pdf.embedJpeg(own) : pdf.embedPng(own);
};
