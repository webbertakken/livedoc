'use client';

// Set web address… on a bookmark (docs/specs/035-pdf-documents/document-tools.md "Changing bookmarks"): the address
// it leads to, typed as a link's is, its own address shown first where it has one; Apply leads the bookmark there, one
// step of undo; an address refused is said under the field and the dialog stays open.
import { useState } from 'react';
import { PDF_LINK_MAX_CHARS, type ShownBookmark } from '@livedoc/pdf-documents';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import { PDF_BOOKMARK_COPY } from '@/lib/pdf-document/pdf-bookmark-menu';
import { IN_PLACE_FIELD, focusField } from './PdfInPlaceForm';

export function PdfBookmarkAddressDialog({
  bookmark,
  onApply,
  onClose,
}: {
  // The bookmark whose address is asked for; closed where null.
  bookmark: ShownBookmark | null;
  /** Leads the bookmark to the address typed; answers what is said where it is refused, else null. */
  onApply: (typed: string) => string | null;
  onClose: () => void;
}) {
  // What is typed, held with the bookmark it was typed for: another bookmark opened starts from its own address.
  const [held, setHeld] = useState<{ id: string | null; typed: string } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const own = bookmark?.target?.kind === 'address' ? bookmark.target.address : '';
  const typed = held && bookmark && held.id === bookmark.id ? held.typed : own;
  const close = () => {
    setHeld(null);
    setProblem(null);
    onClose();
  };
  const apply = () => {
    const said = onApply(typed);
    setProblem(said);
    if (said === null) setHeld(null);
  };
  return (
    <OfficeDialog
      open={bookmark !== null}
      onClose={close}
      title={PDF_BOOKMARK_COPY.addressTitle}
      primary={{ label: PDF_BOOKMARK_COPY.apply, onPress: apply, disabled: typed.trim() === '' }}
    >
      <div className="flex flex-col gap-2" data-pdf-bookmark-address="">
        <label className="flex flex-col gap-1 text-body">
          {PDF_BOOKMARK_COPY.address}
          <input
            type="text"
            inputMode="url"
            ref={focusField}
            value={typed}
            maxLength={PDF_LINK_MAX_CHARS}
            aria-invalid={problem !== null}
            onChange={(event) => {
              if (bookmark) setHeld({ id: bookmark.id, typed: event.target.value });
              setProblem(null);
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              event.preventDefault();
              apply();
            }}
            className={IN_PLACE_FIELD}
          />
        </label>
        {problem ? (
          <p role="alert" className="text-body text-(--office-error)">
            {problem}
          </p>
        ) : null}
      </div>
    </OfficeDialog>
  );
}
