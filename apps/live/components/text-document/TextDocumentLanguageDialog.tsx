'use client';

// File > Language (docs/specs/034-text-documents/tools.md "Language"): a search over the languages the browser can name,
// the one in force selected; choosing one (a press, or Enter on it) sets it and closes. One list box, one tab stop:
// Up and Down move through it, Home and End to its ends; Down from the search goes into it.
import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import { OfficeDialogSearch } from '@/components/office/OfficeDialogFields';
import { languageChoices, matchLanguages } from '@/lib/text-document/text-document-languages';

export function TextDocumentLanguageDialog({
  current,
  locale,
  onChoose,
  onClose,
}: {
  // The document's language, or null for none.
  current: string | null;
  // The browser's language, that each language is named in.
  locale: string;
  onChoose: (tag: string) => void;
  onClose: () => void;
}) {
  const all = useMemo(() => languageChoices(locale), [locale]);
  const [query, setQuery] = useState('');
  const shown = matchLanguages(all, query);
  const list = useRef<HTMLUListElement | null>(null);
  // The document's own tag may carry a region (nl-NL): its language is the one selected.
  const selected = current?.toLowerCase().split(/[-_]/)[0] ?? null;

  const options = () => [...(list.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])];
  const onListKey = (event: KeyboardEvent<HTMLUListElement>) => {
    const items = options();
    const at = items.indexOf(document.activeElement as HTMLElement);
    const to =
      event.key === 'ArrowDown'
        ? Math.min(at + 1, items.length - 1)
        : event.key === 'ArrowUp'
          ? Math.max(at - 1, 0)
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? items.length - 1
              : null;
    if (to !== null) {
      event.preventDefault();
      items[to]?.focus();
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      const tag = (document.activeElement as HTMLElement | null)?.dataset.language;
      if (tag) onChoose(tag);
    }
  };
  // The list's one tab stop: the selected language where it is shown, else the first.
  const stop = shown.some((c) => c.tag === selected) ? selected : (shown[0]?.tag ?? null);

  return (
    <OfficeDialog open onClose={onClose} title="Language">
      <div
        onKeyDown={(event) => {
          if (event.key !== 'ArrowDown' || !(event.target instanceof HTMLInputElement)) return;
          event.preventDefault();
          options()[0]?.focus();
        }}
      >
        <OfficeDialogSearch label="Search languages" value={query} onChange={setQuery} />
      </div>
      {shown.length === 0 ? (
        <p role="status" className="mt-3 text-body text-(--office-muted)">
          No language matches
        </p>
      ) : (
        <ul
          ref={list}
          role="listbox"
          aria-label="Languages"
          onKeyDown={onListKey}
          className="mt-3 max-h-80 overflow-y-auto rounded-control border border-(--office-line) py-1"
        >
          {shown.map((choice) => (
            <li
              key={choice.tag}
              role="option"
              aria-selected={choice.tag === selected}
              data-language={choice.tag}
              tabIndex={choice.tag === stop ? 0 : -1}
              onClick={() => onChoose(choice.tag)}
              className="flex min-h-row cursor-default items-center gap-3 px-3 text-body text-(--office-ink) outline-none hover:bg-(--office-hover) focus-visible:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus) focus-visible:ring-inset aria-selected:font-medium"
            >
              <span aria-hidden="true" className="w-4 text-(--office-primary)">
                {choice.tag === selected ? '✓' : ''}
              </span>
              {choice.name}
            </li>
          ))}
        </ul>
      )}
    </OfficeDialog>
  );
}
