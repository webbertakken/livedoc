'use client';

// A bookmark's title as the file styles it (docs/specs/035-pdf-documents/document-tools.md "Changing bookmarks": Look):
// content, not chrome, so its bold is the file's own weight (sizing-guard.test.ts names it as content).
import type { BookmarkLook } from '@livedoc/pdf-documents';
import { colourName } from '@/components/colour/colour-options';
import { PDF_BOOKMARK_COPY } from '@/lib/pdf-document/pdf-bookmark-menu';

/**
 * A bookmark's title in its look: bold and italic as the file or a change says; a colour of its own as a dot before
 * it, named to a screen reader, the title keeping the panel's ink so it reads in both schemes.
 */
export function BookmarkTitle({ title, look }: { title: string; look: BookmarkLook }) {
  return (
    <>
      {look.colour ? (
        <span
          role="img"
          aria-label={PDF_BOOKMARK_COPY.colourOf(colourName(look.colour))}
          data-pdf-bookmark-colour={look.colour}
          className="size-2.5 shrink-0 rounded-full border border-(--office-line)"
          style={{ background: look.colour }}
        />
      ) : null}
      <span
        className={`min-w-0 flex-1 truncate ${look.bold ? 'font-semibold' : ''} ${look.italic ? 'italic' : ''}`}
      >
        {title}
      </span>
    </>
  );
}
