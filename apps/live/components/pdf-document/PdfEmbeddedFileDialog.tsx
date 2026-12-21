'use client';

// Edit embedded file (docs/specs/035-pdf-documents/document-tools.md "Changing embedded files"): an embedded file's
// Name and Description, saved as one step; an empty name says so and the dialog stays.
import { useState } from 'react';
import {
  PDF_NAME_MAX_CHARS,
  PDF_PROPERTY_MAX_CHARS,
  type EmbeddedFile,
} from '@livedoc/pdf-documents';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import type { EmbeddedFileChange } from '@/lib/pdf-document/usePdfEmbeddedFiles';

export const EDIT_EMBEDDED_FILE_TITLE = 'Edit embedded file';

const FIELD =
  'w-full min-w-0 rounded-control border border-(--office-line) bg-transparent px-2 text-body text-(--office-ink) outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus) pointer-coarse:text-base';

const LABEL = 'flex flex-col gap-1 text-supporting text-(--office-muted)';

export function PdfEmbeddedFileDialog({
  file,
  onSave,
  onClose,
}: {
  file: Pick<EmbeddedFile, 'name' | 'description'>;
  /** Saves the change; answers what is wrong with it, or null where it was made. */
  onSave: (change: EmbeddedFileChange) => string | null;
  onClose: () => void;
}) {
  const [name, setName] = useState(file.name);
  const [description, setDescription] = useState(file.description);
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <OfficeDialog
      open
      onClose={onClose}
      title={EDIT_EMBEDDED_FILE_TITLE}
      primary={{
        label: 'Save',
        onPress: () => {
          const wrong = onSave({ name, description });
          if (wrong) setProblem(wrong);
          else onClose();
        },
      }}
    >
      <div className="flex min-w-0 flex-col gap-4">
        <label className={LABEL}>
          Name
          <input
            type="text"
            value={name}
            maxLength={PDF_NAME_MAX_CHARS}
            aria-invalid={problem ? true : undefined}
            onChange={(event) => setName(event.target.value)}
            className={`${FIELD} h-field pointer-coarse:h-11`}
          />
        </label>
        <label className={LABEL}>
          Description
          <textarea
            value={description}
            rows={3}
            maxLength={PDF_PROPERTY_MAX_CHARS}
            onChange={(event) => setDescription(event.target.value)}
            className={`${FIELD} py-1`}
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
