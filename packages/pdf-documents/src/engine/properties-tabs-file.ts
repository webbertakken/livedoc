// Properties' Security and Fonts as the writer reads the stored file (docs/specs/035-pdf-documents/document-tools.md
// "Security", "Fonts"): its encryption; every action it holds, on opening, on a page, in a mark, a link or a field, in
// a bookmark and in its scripts, each with its next ones; and every font its pages, their forms and their marks'
// drawings use. Each object is read once; loops and depths past the tree limit stop a walk.
import { PdfArray, PdfDict, PdfName, PdfRef, type PDF, type PdfObject } from '@libpdf/core';
import { FileFonts, type FileFont, type FontDescribed, type PdfFontsRead } from '../file-fonts';
import {
  FileSecurity,
  type ActionWanted,
  type FileEncryption,
  type PdfSecurityRead,
} from '../file-security';
import { PDF_ACTIONS_READ_MAX, PDF_FONTS_MAX, PDF_MAX_TREE_DEPTH } from '../limits';

const resolved = (pdf: PDF, value: PdfObject | undefined): PdfObject | undefined =>
  value instanceof PdfRef ? (pdf.getObject(value) ?? undefined) : value;

const dictOf = (pdf: PDF, value: PdfObject | undefined): PdfDict | null => {
  const read = resolved(pdf, value);
  return read instanceof PdfDict ? read : null;
};

const arrayOf = (pdf: PDF, value: PdfObject | undefined): PdfObject[] => {
  const read = resolved(pdf, value);
  return read instanceof PdfArray ? read.toArray() : [];
};

const nameOf = (pdf: PDF, value: PdfObject | undefined): string | null => {
  const read = resolved(pdf, value);
  return read instanceof PdfName ? read.value : null;
};

/**
 * The file's encryption, as the writer read it; null where it is not encrypted. Whether it asks a password to open is
 * the engine's to say (`openPassword`: it was opened with one): the writer cannot tell once it has opened it.
 */
export function readEncryption(pdf: PDF, openPassword: boolean): FileEncryption | null {
  const security = pdf.getSecurity();
  if (!security.isEncrypted) return null;
  const algorithm = security.algorithm;
  return {
    algorithm: algorithm === 'AES-256' || algorithm === 'AES-128' ? algorithm : 'RC4',
    bits: security.keyLength ?? (algorithm === 'AES-256' ? 256 : 128),
    openPassword,
    permissionsPassword: security.hasOwnerPassword ?? false,
  };
}

/** Every action the file holds that LiveDoc never performs, by kind, and how many scripts it carries. */
export function readSecurity(
  pdf: PDF,
  openPassword: boolean,
  most = PDF_ACTIONS_READ_MAX,
): PdfSecurityRead {
  const wanted = new Map<ActionWanted, number>();
  const seen = new Set<PdfObject>();
  let read = 0;
  let scripts = 0;
  let cut = false;

  // An action and each of its next ones.
  const action = (value: PdfObject | undefined, depth = 0): void => {
    const dict = dictOf(pdf, value);
    if (!dict || seen.has(dict) || depth >= PDF_MAX_TREE_DEPTH) return;
    if (read >= most) {
      cut = true;
      return;
    }
    seen.add(dict);
    read += 1;
    const type = nameOf(pdf, dict.get('S'));
    if (type === 'JavaScript') scripts += 1;
    const kind = FileSecurity.wantedOf(type);
    if (kind) wanted.set(kind, (wanted.get(kind) ?? 0) + 1);
    const next = resolved(pdf, dict.get('Next'));
    if (next instanceof PdfArray) for (const each of next.toArray()) action(each, depth + 1);
    else action(next, depth + 1);
  };
  // A dictionary of triggers (`/AA`): each its action.
  const triggers = (value: PdfObject | undefined): void => {
    const dict = dictOf(pdf, value);
    if (dict) for (const [, each] of dict) action(each);
  };
  // A field and the fields under it: each one's triggers and its own action.
  const field = (value: PdfObject | undefined, depth: number): void => {
    const dict = dictOf(pdf, value);
    if (!dict || seen.has(dict) || depth >= PDF_MAX_TREE_DEPTH) return;
    seen.add(dict);
    action(dict.get('A'));
    triggers(dict.get('AA'));
    for (const kid of arrayOf(pdf, dict.get('Kids'))) field(kid, depth + 1);
  };
  // A name tree's values, each an action (the document's scripts).
  const names = (value: PdfObject | undefined, depth: number): void => {
    const node = dictOf(pdf, value);
    if (!node || seen.has(node) || depth >= PDF_MAX_TREE_DEPTH) return;
    seen.add(node);
    const pairs = arrayOf(pdf, node.get('Names'));
    for (let at = 1; at < pairs.length; at += 2) action(pairs[at]);
    for (const kid of arrayOf(pdf, node.get('Kids'))) names(kid, depth + 1);
  };
  // A bookmark and those after and under it.
  const bookmarks = (value: PdfObject | undefined, depth: number): void => {
    for (let item = dictOf(pdf, value); item && !seen.has(item);) {
      if (depth >= PDF_MAX_TREE_DEPTH) return;
      seen.add(item);
      action(item.get('A'));
      bookmarks(item.get('First'), depth + 1);
      item = dictOf(pdf, item.get('Next'));
    }
  };

  const catalog = pdf.getCatalog();
  action(catalog.get('OpenAction'));
  triggers(catalog.get('AA'));
  names(dictOf(pdf, catalog.get('Names'))?.get('JavaScript'), 0);
  for (const page of pdf.getPages()) {
    triggers(page.dict.get('AA'));
    for (const annotation of arrayOf(pdf, page.dict.get('Annots'))) {
      const dict = dictOf(pdf, annotation);
      if (!dict) continue;
      action(dict.get('A'));
      triggers(dict.get('AA'));
    }
  }
  for (const each of arrayOf(pdf, dictOf(pdf, catalog.get('AcroForm'))?.get('Fields')))
    field(each, 0);
  bookmarks(dictOf(pdf, catalog.get('Outlines'))?.get('First'), 0);
  return { encryption: readEncryption(pdf, openPassword), wanted, scripts, cut };
}

/** A font's dictionary as the Fonts tab reads it. */
function describe(pdf: PDF, font: PdfDict): FontDescribed {
  const subtype = nameOf(pdf, font.get('Subtype')) ?? '';
  const descendant =
    subtype === 'Type0' ? dictOf(pdf, arrayOf(pdf, font.get('DescendantFonts'))[0]) : null;
  const descriptor = dictOf(pdf, (descendant ?? font).get('FontDescriptor'));
  const file =
    (['FontFile', 'FontFile2', 'FontFile3'] as const).find((key) => descriptor?.has(key)) ?? null;
  const fileSubtype =
    file === 'FontFile3' ? nameOf(pdf, dictOf(pdf, descriptor!.get(file))?.get('Subtype')) : null;
  const encoding = resolved(pdf, font.get('Encoding'));
  return {
    base: nameOf(pdf, font.get('BaseFont')) ?? '',
    subtype,
    descendant: descendant ? nameOf(pdf, descendant.get('Subtype')) : null,
    file,
    fileSubtype,
    encoding:
      encoding instanceof PdfName
        ? { name: encoding.value }
        : encoding instanceof PdfDict
          ? 'custom'
          : null,
  };
}

/** Every font the pages use, each once, sorted by name: their resources, their forms', their marks' drawings'. */
export function readFonts(pdf: PDF, most = PDF_FONTS_MAX): PdfFontsRead {
  const fonts: FileFont[] = [];
  const seen = new Set<PdfObject>();
  // A resources dictionary: its fonts, then its forms' own resources, and a Type 3 font's.
  const resources = (value: PdfObject | undefined, depth: number): void => {
    const dict = dictOf(pdf, value);
    if (!dict || seen.has(dict) || depth >= PDF_MAX_TREE_DEPTH) return;
    seen.add(dict);
    const fontsHere = dictOf(pdf, dict.get('Font'));
    if (fontsHere)
      for (const [, each] of fontsHere) {
        const font = dictOf(pdf, each);
        if (!font || seen.has(font)) continue;
        seen.add(font);
        fonts.push(FileFonts.of(describe(pdf, font)));
        resources(font.get('Resources'), depth + 1);
      }
    const objects = dictOf(pdf, dict.get('XObject'));
    if (objects)
      for (const [, each] of objects) {
        const form = dictOf(pdf, each);
        if (form && nameOf(pdf, form.get('Subtype')) === 'Form')
          resources(form.get('Resources'), depth + 1);
      }
  };
  // A page's resources, its own or the nearest parent's.
  const inherited = (page: PdfDict): PdfObject | undefined => {
    for (
      let node: PdfDict | null = page, depth = 0;
      node && depth < PDF_MAX_TREE_DEPTH;
      depth += 1
    ) {
      const own = node.get('Resources');
      if (own) return own;
      node = dictOf(pdf, node.get('Parent'));
    }
    return undefined;
  };
  // An appearance: a stream, or a dictionary of states each a stream, each a form with resources.
  const appearance = (value: PdfObject | undefined): void => {
    const read = resolved(pdf, value);
    if (!(read instanceof PdfDict)) return;
    if (read.get('Resources') || nameOf(pdf, read.get('Subtype')) === 'Form') {
      resources(read.get('Resources'), 1);
      return;
    }
    for (const [, state] of read) resources(dictOf(pdf, state)?.get('Resources'), 1);
  };
  for (const page of pdf.getPages()) {
    resources(inherited(page.dict), 0);
    for (const annotation of arrayOf(pdf, page.dict.get('Annots'))) {
      const shown = dictOf(pdf, dictOf(pdf, annotation)?.get('AP'));
      if (shown) for (const [, each] of shown) appearance(each);
    }
  }
  const listed = FileFonts.listed(fonts);
  return { fonts: listed.slice(0, most), cut: listed.length > most };
}
