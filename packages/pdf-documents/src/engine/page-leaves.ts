// Every object a page draws, down through the forms it draws with (docs/specs/035-pdf-documents/
// redaction-and-protection.md "What each row reads and removes"): where it shows on the page, by its matrix and the
// clips around it, and which operators of which content stream draw it. The reader says the first, the writer's
// reading of the content the second; a page on which the two do not agree is not read.
import { PdfDict, PdfStream, type PDF, type PdfObject } from '@libpdf/core';
import type { PageMatrix } from '../engine-contract';
import { PDF_HIDDEN_OBJECTS_MAX, PDF_MAX_TREE_DEPTH } from '../limits';
import type { Box } from '../mark';
import { boundsUnder } from '../redaction-boxes';
import { drawnIn, type Drawn, type DrawnKind } from './drawn-operations';
import { inherited } from './inherited';
import { entriesOf } from './kept-resources';
import { clipBoxOf } from './object-crop';
import { compose, IDENTITY, matrixOf } from './object-matrix';
import { contentStreamsOf, joinedContent, resolved } from './page-content';
import type { ReaderFile } from './reader-file';

/** Content objects are drawn by: a page's streams as one, or a form's. */
export type Content = {
  /** The page or the form that holds it. */
  readonly holder: PdfDict;
  readonly bytes: Uint8Array;
  readonly resources: PdfDict;
  readonly drawn: readonly Drawn[];
};

/** One text, path, picture or shading, where a page draws it. */
export type Leaf = {
  readonly content: Content;
  /** Its place among the objects its content draws. */
  readonly at: number;
  readonly kind: Exclude<DrawnKind, 'form'>;
  /** The reader's handle on it. */
  readonly object: number;
  /** From its content's space to the page's. */
  readonly outer: PageMatrix;
  /** Its bounds on the page; null where the reader gives none. */
  readonly bounds: Box | null;
  /** What the clips around it leave of the page; null for no clip. */
  readonly clip: Box | null;
  /** The forms it is drawn through, the page's own first. */
  readonly forms: readonly number[];
};

/** The reader's kinds of object, by its numbers: FPDF_PAGEOBJ_TEXT, _PATH, _IMAGE, _SHADING and _FORM. */
const KINDS: readonly (DrawnKind | null)[] = [null, 'text', 'path', 'picture', 'shading', 'form'];
const SCRATCH_BYTES = 32;

/** What two boxes share; one whose sides are turned about where they share nothing. */
export const cutTo = (a: Box, b: Box | null): Box =>
  b ? [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])] : a;

/** The contents a file's pages and forms draw from, each read once. */
export class Contents {
  readonly #pdf: PDF;
  readonly #read = new Map<PdfDict, Content | null>();

  constructor(pdf: PDF) {
    this.#pdf = pdf;
  }

  /** What a name of `resources` names. */
  named(resources: PdfDict, category: string, name: string): PdfObject | undefined {
    return resolved(this.#pdf, entriesOf(this.#pdf, resources, category)?.get(name));
  }

  #kindOf(resources: PdfDict, category: 'XObject' | 'Shading', name: string): DrawnKind | null {
    const value = this.named(resources, category, name);
    if (category === 'Shading') return value ? 'shading' : null;
    if (!(value instanceof PdfStream)) return null;
    const subtype = value.getName('Subtype')?.value;
    return subtype === 'Image' ? 'picture' : subtype === 'Form' ? 'form' : null;
  }

  #content(holder: PdfDict, bytes: Uint8Array, resources: PdfDict): Content {
    const drawn = drawnIn(bytes, (category, name) => this.#kindOf(resources, category, name));
    return { holder, bytes, resources, drawn };
  }

  /** The content a page draws; null where it cannot be read. */
  page(page: PdfDict): Content | null {
    const held = this.#read.get(page);
    if (held !== undefined) return held;
    const bytes = joinedContent(contentStreamsOf(this.#pdf, page));
    const resources = resolved(this.#pdf, inherited(this.#pdf, page, 'Resources'));
    const read = bytes
      ? this.#content(page, bytes, resources instanceof PdfDict ? resources : new PdfDict())
      : null;
    this.#read.set(page, read);
    return read;
  }

  /** The content a form draws, with the resources around it where it has none; null where it cannot be read. */
  form(form: PdfStream, lent: PdfDict): Content | null {
    const held = this.#read.get(form);
    if (held !== undefined) return held;
    const own = resolved(this.#pdf, form.get('Resources'));
    let read: Content | null = null;
    try {
      read = this.#content(form, form.getDecodedData(), own instanceof PdfDict ? own : lent);
    } catch {
      // A form whose content cannot be unpacked: the page that draws it is not read.
    }
    this.#read.set(form, read);
    return read;
  }
}

/** What a page draws, first to last; null where it cannot be read to the end. */
export function leavesOf(
  file: ReaderFile,
  page: number,
  contents: Contents,
  holder: PdfDict,
): Leaf[] | null {
  const { p } = file;
  const at = file.alloc(SCRATCH_BYTES);
  const leaves: Leaf[] = [];
  const visit = (
    content: Content | null,
    objects: readonly number[],
    outer: PageMatrix,
    clip: Box | null,
    forms: readonly number[],
  ): boolean => {
    if (!content || forms.length > PDF_MAX_TREE_DEPTH) return false;
    if (leaves.length + objects.length > PDF_HIDDEN_OBJECTS_MAX) return false;
    const kinds = objects.map((object) => KINDS[p.FPDFPageObj_GetType(object)]);
    const { drawn } = content;
    if (kinds.length !== drawn.length || kinds.some((kind, index) => kind !== drawn[index]!.kind))
      return false;
    return objects.every((object, index) => {
      const { kind, name } = drawn[index]!;
      const own = clipBoxOf(file, object);
      const left = own ? cutTo(boundsUnder(own, outer), clip) : clip;
      if (kind !== 'form') {
        const bounds = boundsOf(file, object, at);
        leaves.push({
          ...{ content, at: index, kind, object, outer, clip: left, forms },
          bounds: bounds && boundsUnder(bounds, outer),
        });
        return true;
      }
      const matrix = matrixOf(file, object, at);
      const form = contents.named(content.resources, 'XObject', name);
      if (!matrix || !(form instanceof PdfStream)) return false;
      const inside = Array.from(
        { length: Math.max(p.FPDFFormObj_CountObjects(object), 0) },
        (_, n) => p.FPDFFormObj_GetObject(object, n),
      );
      return visit(contents.form(form, content.resources), inside, compose(matrix, outer), left, [
        ...forms,
        object,
      ]);
    });
  };
  try {
    const objects = Array.from({ length: Math.max(p.FPDFPage_CountObjects(page), 0) }, (_, index) =>
      p.FPDFPage_GetObject(page, index),
    );
    return visit(contents.page(holder), objects, IDENTITY, null, []) ? leaves : null;
  } finally {
    file.free(at);
  }
}

/** An object's bounds in its content's space; null where the reader gives none. `at`: 16 bytes of its memory. */
function boundsOf(file: ReaderFile, object: number, at: number): Box | null {
  if (!file.p.FPDFPageObj_GetBounds(object, at, at + 4, at + 8, at + 12)) return null;
  return [0, 4, 8, 12].map((offset) =>
    file.held(file.runtime.getValue(at + offset, 'float')),
  ) as unknown as Box;
}
