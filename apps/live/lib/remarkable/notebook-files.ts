// The reMarkable import's pick read (docs/specs/020-import-export/remarkable-import.md "Where it lives", "Errors"):
// each picked file read as a notebook on its own, in the browser; a file refused is named with its rejection's copy
// beside the others, which still read. Nothing leaves the browser.
import { PACKAGE_MAX_BYTES } from '@livedoc/office-packages';
import { readNotebook, RM_REJECTION_COPY, type RmNotebook } from '@livedoc/remarkable';
import { debugLog } from '@/lib/debug-log';

/** A notebook read from a picked file. */
export type RemarkableNotebookFile = { fileName: string; notebook: RmNotebook };

export type RemarkableNotebookFiles = {
  notebooks: RemarkableNotebookFile[];
  failures: { title: string; message: string }[];
};

export async function readNotebookFiles(files: readonly File[]): Promise<RemarkableNotebookFiles> {
  const out: RemarkableNotebookFiles = { notebooks: [], failures: [] };
  for (const file of files) {
    // Over the zip reader's budget (R22): refused before its bytes are held at all.
    if (file.size > PACKAGE_MAX_BYTES) {
      debugLog('[remarkable] read', { file: file.name, rejection: 'notebook-too-big' });
      out.failures.push({ title: file.name, message: RM_REJECTION_COPY['notebook-too-big'] });
      continue;
    }
    const read = await readNotebook(new Uint8Array(await file.arrayBuffer()));
    if (!read.ok) {
      debugLog('[remarkable] read', { file: file.name, rejection: read.rejection });
      out.failures.push({ title: file.name, message: read.message });
      continue;
    }
    debugLog('[remarkable] read', { file: file.name, pages: read.notebook.pages.length });
    out.notebooks.push({ fileName: file.name, notebook: read.notebook });
  }
  return out;
}
