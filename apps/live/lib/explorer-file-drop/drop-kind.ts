// What a dropped file becomes (docs/specs/013-workspace/explorer-file-drop.md "What a drop takes"), by its extension;
// a PDF is checked by its bytes again before anything is sent.
import type { FileKind } from './upload-queue';

const KINDS: Readonly<Record<string, FileKind>> = {
  pdf: 'pdf',
  ods: 'spreadsheet',
  fods: 'spreadsheet',
  xlsx: 'spreadsheet',
  csv: 'spreadsheet',
  tsv: 'spreadsheet',
  odt: 'text-document',
  fodt: 'text-document',
  ott: 'text-document',
  docx: 'text-document',
  dotx: 'text-document',
  docm: 'text-document',
  txt: 'text-document',
  md: 'text-document',
  markdown: 'text-document',
  html: 'text-document',
  htm: 'text-document',
  rtf: 'text-document',
};

export function dropKindOf(fileName: string): FileKind | null {
  const extension = /\.([^.]+)$/.exec(fileName)?.[1]?.toLowerCase();
  return (extension && KINDS[extension]) || null;
}
