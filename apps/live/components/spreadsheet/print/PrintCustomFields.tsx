'use client';

// Edit Custom Fields (docs/specs/029-sheets/files-and-print.md "Headers and Footers", D700): the six places' words in
// six labelled boxes, and Insert Field putting a field where the last box's caret was, in the braces the checkboxes
// write. Each box holds up to PRINT_FIELD_MAX_CHARS characters.
import { useRef, useState } from 'react';
import { Button, TextInput } from '@livedoc/ui';
import { PRINT_FIELD_MAX_CHARS, type PrintBand, type ResolvedPrint } from '@livedoc/sheets';
import { OfficeDialogSelect } from '@/components/office/OfficeDialogFields';

type Band = 'head' | 'foot';
type Place = keyof PrintBand;
type Box = { readonly band: Band; readonly place: Place };

const BOXES: readonly (Box & { readonly label: string })[] = [
  { band: 'head', place: 'l', label: 'Header Left' },
  { band: 'head', place: 'c', label: 'Header Centre' },
  { band: 'head', place: 'r', label: 'Header Right' },
  { band: 'foot', place: 'l', label: 'Footer Left' },
  { band: 'foot', place: 'c', label: 'Footer Centre' },
  { band: 'foot', place: 'r', label: 'Footer Right' },
];

export const PRINT_FIELD_WORDS = {
  page: 'Page Number',
  pages: 'Page Count',
  title: 'Workbook Title',
  sheet: 'Sheet Name',
  date: 'Date',
  time: 'Time',
} as const;
type Field = keyof typeof PRINT_FIELD_WORDS;
const FIELDS = ['', ...Object.keys(PRINT_FIELD_WORDS)] as readonly ('' | Field)[];

export function PrintCustomFields({
  draft,
  onDraft,
}: {
  readonly draft: ResolvedPrint;
  readonly onDraft: (next: ResolvedPrint) => void;
}) {
  const [open, setOpen] = useState(false);
  // The last box focused and its caret: where Insert Field puts a field.
  const caret = useRef<Box & { at: number | null }>({ band: 'head', place: 'l', at: null });
  const inputs = useRef(new Map<string, HTMLInputElement>());
  const words = (box: Box) => draft[box.band][box.place] ?? '';
  const write = (box: Box, text: string) =>
    onDraft({ ...draft, [box.band]: { ...draft[box.band], [box.place]: text } });
  const insert = (field: Field) => {
    const box = caret.current;
    const now = words(box);
    const at = box.at ?? now.length;
    const token = `{${field}}`;
    if (now.length + token.length > PRINT_FIELD_MAX_CHARS) return;
    write(box, now.slice(0, at) + token + now.slice(at));
    caret.current = { ...box, at: at + token.length };
    const input = inputs.current.get(`${box.band}${box.place}`);
    input?.focus();
    requestAnimationFrame(() => input?.setSelectionRange(at + token.length, at + token.length));
  };

  return (
    <div className="flex flex-col gap-2">
      <Button
        size="sm"
        variant="ghost"
        aria-expanded={open}
        onClick={() => setOpen((was) => !was)}
        className="self-start"
      >
        Edit Custom Fields
      </Button>
      {open ? (
        <div className="flex flex-col gap-2" role="group" aria-label="Custom Fields">
          {BOXES.map((box) => (
            <label
              key={`${box.band}${box.place}`}
              className="flex flex-col gap-1 text-supporting text-(--office-muted)"
            >
              {box.label}
              <TextInput
                ref={(input) => {
                  const key = `${box.band}${box.place}`;
                  if (input) inputs.current.set(key, input);
                  else inputs.current.delete(key);
                }}
                value={words(box)}
                maxLength={PRINT_FIELD_MAX_CHARS}
                onChange={(e) => {
                  caret.current = { ...box, at: e.target.selectionStart };
                  write(box, e.target.value);
                }}
                onSelect={(e) => {
                  caret.current = { ...box, at: e.currentTarget.selectionStart };
                }}
                onFocus={(e) => {
                  caret.current = { ...box, at: e.currentTarget.selectionStart };
                }}
              />
            </label>
          ))}
          <OfficeDialogSelect
            label="Insert Field"
            value=""
            options={FIELDS}
            labelOf={(field) => (field ? PRINT_FIELD_WORDS[field] : 'Choose a field')}
            onChange={(field) => {
              if (field) insert(field);
            }}
          />
        </div>
      ) : null}
    </div>
  );
}
