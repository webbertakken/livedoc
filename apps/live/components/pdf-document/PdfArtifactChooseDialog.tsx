'use client';

// Which header and footer set or watermark to update or remove, where there are several
// (docs/specs/035-pdf-documents/document-tools.md "The dialog"): each named, another program's after LiveDoc's, and
// Remove also offering All.
import { useId, useState } from 'react';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import { PAGES_OPTION, PAGES_RADIO } from './PdfPagesChoice';

const ALL = 'all';

/** The words a choice is offered in. */
export type PdfArtifactChooseCopy = {
  readonly updateTitle: string;
  readonly removeTitle: string;
  readonly update: string;
  readonly remove: string;
  readonly chooseUpdate: string;
  readonly chooseRemove: string;
  readonly all: string;
  readonly others: string;
};

export function PdfArtifactChooseDialog({
  op,
  named,
  others,
  copy,
  onChoose,
  onClose,
}: {
  op: 'update' | 'remove';
  // Those standing, each with its name, in the order added.
  named: readonly { readonly id: string; readonly label: string }[];
  // Another program's id, where theirs stand.
  others: string | null;
  copy: PdfArtifactChooseCopy;
  // The one chosen; null for All.
  onChoose: (id: string | null) => void;
  onClose: () => void;
}) {
  const name = useId();
  const options = [
    ...named,
    ...(others === null ? [] : [{ id: others, label: copy.others }]),
    ...(op === 'remove' ? [{ id: ALL, label: copy.all }] : []),
  ];
  const [chosen, setChosen] = useState<string>(options[0]?.id ?? '');
  return (
    <OfficeDialog
      open
      onClose={onClose}
      title={op === 'update' ? copy.updateTitle : copy.removeTitle}
      primary={{
        label: op === 'update' ? copy.update : copy.remove,
        onPress: () => onChoose(chosen === ALL ? null : chosen),
        disabled: chosen === '',
      }}
    >
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-2 text-body">
          {op === 'update' ? copy.chooseUpdate : copy.chooseRemove}
        </legend>
        {options.map(({ id, label }) => (
          <label key={id} className={PAGES_OPTION}>
            <input
              type="radio"
              name={name}
              className={PAGES_RADIO}
              checked={chosen === id}
              onChange={() => setChosen(id)}
            />
            <span className="min-w-0 truncate">{label}</span>
          </label>
        ))}
      </fieldset>
    </OfficeDialog>
  );
}
