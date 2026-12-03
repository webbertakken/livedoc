// Test-only: a `.rmdoc` as the reMarkable desktop app exports one, built from pages and the JSON beside them.
import { writeZip } from '@livedoc/office-packages';

export const NOTEBOOK_ID = '2b6e4c1a-0000-4000-8000-000000000001';

type RmdocParts = {
  id?: string;
  metadata?: Record<string, unknown> | string;
  content?: Record<string, unknown> | string;
  pages?: { id: string; bytes?: Uint8Array }[];
  extra?: { name: string; data: Uint8Array }[];
};

const json = (value: Record<string, unknown> | string) =>
  new TextEncoder().encode(typeof value === 'string' ? value : JSON.stringify(value));

/** The content's `cPages`, pages in the order given. */
export const cPages = (ids: string[]) => ({
  fileType: 'notebook',
  formatVersion: 2,
  cPages: {
    pages: ids.map((id, i) => ({
      id,
      idx: { timestamp: '1:2', value: String.fromCharCode(97 + i) },
    })),
  },
});

export function rmdoc(parts: RmdocParts = {}): Uint8Array<ArrayBuffer> {
  const id = parts.id ?? NOTEBOOK_ID;
  const pages = parts.pages ?? [];
  return writeZip([
    {
      name: `${id}.metadata`,
      data: json(
        parts.metadata ?? {
          visibleName: 'Meeting notes',
          type: 'DocumentType',
          createdTime: '1764400000000',
          lastModified: '1764403600000',
        },
      ),
    },
    { name: `${id}.content`, data: json(parts.content ?? cPages(pages.map((p) => p.id))) },
    ...pages.filter((p) => p.bytes).map((p) => ({ name: `${id}/${p.id}.rm`, data: p.bytes! })),
    ...(parts.extra ?? []),
  ]);
}
