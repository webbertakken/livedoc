'use client';

// A dropdown's or a list's Options (docs/specs/035-pdf-documents/building-fields.md "Properties": Options): its
// options in order, each a shown name and a stored value, renamed and given a value by Enter or by leaving it, moved
// up and down, removed but the last, and added; Sorted, which orders them and stills the moves; the default option;
// and a dropdown's Typing allowed or a list's Several allowed. A rename keeps the default; a removal of it leaves none.
import { useState, type ReactNode } from 'react';
import {
  BuiltFields,
  PDF_FIELD_NAME_MAX_CHARS,
  PDF_FIELD_OPTIONS_MAX,
  type BuiltFieldChoice,
} from '@livedoc/pdf-documents';
import { OFFICE_PANEL_CONTROL } from '@/components/office/OfficePanel';
import { PANEL_LABEL, PanelListField } from '@/components/text-document/TextDocumentPanelFields';
import { ArrowDownIcon, ArrowUpIcon, PlusIcon, Tooltip, TrashIcon } from '@livedoc/ui';
import type { PdfFieldProperties } from '@/lib/pdf-document/usePdfFieldProperties';
import { PanelCheck } from './PdfFieldPanelControls';

/** The default option's list entry for none. */
const NO_DEFAULT = '';

const ICON_BUTTON =
  'touch-target relative grid size-row shrink-0 place-items-center rounded-control text-(--office-ink) outline-none hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus) disabled:opacity-40';

/** A text of a row, taken by Enter or by leaving it; Escape puts back what it shows. */
function RowText({
  label,
  shown,
  placeholder,
  disabled,
  onTake,
}: {
  label: string;
  shown: string;
  placeholder?: string;
  disabled: boolean;
  onTake: (typed: string) => void;
}) {
  const [typed, setTyped] = useState(shown);
  return (
    <input
      aria-label={label}
      className={`${OFFICE_PANEL_CONTROL} min-w-0 flex-1`}
      value={typed}
      placeholder={placeholder}
      maxLength={PDF_FIELD_NAME_MAX_CHARS}
      disabled={disabled}
      onChange={(event) => setTyped(event.target.value)}
      onBlur={() => {
        if (typed !== shown) onTake(typed);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          if (typed !== shown) onTake(typed);
        } else if (event.key === 'Escape' && typed !== shown) {
          event.preventDefault();
          event.stopPropagation();
          setTyped(shown);
        }
      }}
    />
  );
}

function IconButton({
  name,
  disabled,
  onPress,
  children,
}: {
  name: string;
  disabled: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <Tooltip label={name}>
      <button
        type="button"
        aria-label={name}
        className={ICON_BUTTON}
        disabled={disabled}
        onClick={onPress}
      >
        {children}
      </button>
    </Tooltip>
  );
}

/** A name for an option added: "Option n", one past the highest of its kind. */
const addedName = (choices: readonly BuiltFieldChoice[]): string => {
  let n = choices.length + 1;
  while (choices.some(({ text }) => text === `Option ${n}`)) n += 1;
  return `Option ${n}`;
};

export function PdfFieldChoiceOptions({
  properties,
  selected,
}: {
  properties: PdfFieldProperties;
  selected: NonNullable<PdfFieldProperties['field']>;
}) {
  const { field, options, id } = selected;
  const locked = selected.general.locked;
  const choices = BuiltFields.choices(field);
  const write = (next: readonly BuiltFieldChoice[], defaultOption = options.defaultOption) =>
    properties.setChoices(next, defaultOption);
  const rename = (at: number, text: string) =>
    write(
      choices.map((choice, each) => (each === at ? { ...choice, text } : choice)),
      choices[at]!.text === options.defaultOption ? text : options.defaultOption,
    );
  const revalue = (at: number, value: string) =>
    write(choices.map((choice, each) => (each === at ? { ...choice, value } : choice)));
  const move = (at: number, by: -1 | 1) => {
    const next = [...choices];
    [next[at], next[at + by]] = [next[at + by]!, next[at]!];
    write(next);
  };
  const remove = (at: number) =>
    write(
      choices.filter((_, each) => each !== at),
      choices[at]!.text === options.defaultOption ? NO_DEFAULT : options.defaultOption,
    );
  const add = () => {
    const text = addedName(choices);
    write([...choices, { text, value: text }]);
  };
  const refused = properties.choicesRefused;
  return (
    <>
      <div role="group" aria-labelledby={`${id}-choices`} className="flex flex-col gap-1">
        <span id={`${id}-choices`} className={PANEL_LABEL}>
          Options
        </span>
        {choices.map((choice, at) => {
          const n = at + 1;
          return (
            <div
              // A row is its option's: a rename or a move starts its texts afresh.
              key={`${id} ${at} ${choice.text} ${choice.value}`}
              className="flex items-center gap-1"
            >
              <RowText
                label={`Option ${n}`}
                shown={choice.text}
                disabled={locked}
                onTake={(text) => rename(at, text)}
              />
              <RowText
                label={`Stored value of option ${n}`}
                shown={choice.value === choice.text ? '' : choice.value}
                placeholder="As shown"
                disabled={locked}
                onTake={(value) => revalue(at, value || choice.text)}
              />
              <IconButton
                name={`Move option ${n} up`}
                disabled={locked || options.sorted || at === 0}
                onPress={() => move(at, -1)}
              >
                <ArrowUpIcon size={16} />
              </IconButton>
              <IconButton
                name={`Move option ${n} down`}
                disabled={locked || options.sorted || at === choices.length - 1}
                onPress={() => move(at, 1)}
              >
                <ArrowDownIcon size={16} />
              </IconButton>
              <IconButton
                name={`Remove option ${n}`}
                disabled={locked || choices.length === 1}
                onPress={() => remove(at)}
              >
                <TrashIcon size={16} />
              </IconButton>
            </div>
          );
        })}
        {refused ? (
          <p role="alert" className="text-supporting text-(--office-error)">
            {refused}
          </p>
        ) : null}
        <button
          type="button"
          className="touch-target relative flex h-row items-center gap-1 self-start rounded-control px-2 text-body text-(--office-primary) outline-none hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus) disabled:opacity-40"
          disabled={locked || choices.length >= PDF_FIELD_OPTIONS_MAX}
          onClick={add}
        >
          <PlusIcon size={16} />
          Add option
        </button>
      </div>
      <PanelCheck
        checked={options.sorted}
        disabled={locked}
        onCheck={(sorted) => properties.setProperties({ sorted })}
      >
        Sorted
      </PanelCheck>
      {/* Listed by place, the panel's lists keeping an empty value for mixed. */}
      <PanelListField
        label="Default option"
        value={String(choices.findIndex(({ text }) => text === options.defaultOption))}
        options={[
          ['-1', 'None'] as const,
          ...choices.map(({ text }, at) => [String(at), text] as const),
        ]}
        disabled={locked}
        onChoose={(at) => write(choices, choices[Number(at)]?.text ?? NO_DEFAULT)}
      />
      {field.type === 'dropdown' ? (
        <PanelCheck
          checked={options.typing}
          disabled={locked}
          onCheck={(typing) => properties.setProperties({ typing })}
        >
          Typing allowed
        </PanelCheck>
      ) : (
        <PanelCheck
          checked={options.several}
          disabled={locked}
          onCheck={(several) => properties.setProperties({ several })}
        >
          Several allowed
        </PanelCheck>
      )}
    </>
  );
}
