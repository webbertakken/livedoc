'use client';

// Redaction codes (docs/specs/035-pdf-documents/redaction-and-protection.md "Redaction codes"): the shell's dialog with
// a person's sets on the left and the chosen set's codes on the right, each a tick, its words and its meaning; Use codes
// makes the ticked codes, in their set's order, the mark's overlay words. Sets are made, renamed and deleted under the
// sets, codes made under the codes and changed or deleted on their rows, each in a form in place; every change is
// redaction-code-sets.ts', LiveDoc's at once, and one refused or failed is said under its form.
import { useState, type KeyboardEvent } from 'react';
import {
  PDF_REDACTION_CODE_MAX_CHARS,
  PDF_REDACTION_CODE_MEANING_MAX_CHARS,
  PDF_REDACTION_CODE_SET_NAME_MAX_CHARS,
  RedactionCodes,
  type RedactionCode,
  type RedactionCodeSetRecord,
} from '@livedoc/pdf-documents';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import {
  REDACTION_CODES_COPY,
  deleteCode,
  deleteCodeSet,
  makeCodeSet,
  renameCodeSet,
  retryRedactionCodeSets,
  saveCode,
  useRedactionCodeSets,
  type CodeSetChanged,
} from '@/lib/pdf-document/redaction-code-sets';

const FIELD =
  'h-field w-full min-w-0 rounded-control border border-(--office-line) bg-transparent px-2 text-body text-(--office-ink) outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus) pointer-coarse:h-11 pointer-coarse:text-base';

const BUTTON =
  'h-field shrink-0 rounded-control px-2 text-body text-(--office-ink) outline-none hover:bg-(--office-menu-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus) disabled:opacity-40 disabled:hover:bg-transparent pointer-coarse:h-11';

/** A form asked for in place: one at a time. */
type Asking =
  | { readonly kind: 'new-set' }
  | { readonly kind: 'rename-set' }
  | { readonly kind: 'delete-set' }
  | { readonly kind: 'new-code' }
  | { readonly kind: 'edit-code'; readonly at: number }
  | { readonly kind: 'delete-code'; readonly at: number }
  | null;

/** A field asked for in place takes the caret as it appears; stable, so it is focused once. */
const focusField = (field: HTMLInputElement | null) => field?.focus({ preventScroll: true });

/** Enter saves a form in place, never the dialog's Use codes; Escape cancels it, never the dialog. */
const formKeys = (save: () => void, cancel: () => void) => (event: KeyboardEvent) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    save();
  } else if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    cancel();
  }
};

function FormButtons({
  save,
  cancel,
  saveLabel = 'Save',
}: {
  save: () => void;
  cancel: () => void;
  saveLabel?: string;
}) {
  return (
    <div className="flex justify-end gap-2">
      <button type="button" className={BUTTON} onClick={cancel}>
        Cancel
      </button>
      <button type="button" className={`${BUTTON} border border-(--office-line)`} onClick={save}>
        {saveLabel}
      </button>
    </div>
  );
}

/** A set's name asked for in place: New set, or Rename set. */
function NameForm({
  label,
  shown,
  onSave,
  onCancel,
}: {
  label: string;
  shown: string;
  onSave: (typed: string) => void;
  onCancel: () => void;
}) {
  const [typed, setTyped] = useState(shown);
  const save = () => onSave(typed);
  return (
    <div
      role="group"
      aria-label={label}
      className="flex flex-col gap-2"
      onKeyDown={formKeys(save, onCancel)}
    >
      <input
        type="text"
        aria-label="Set name"
        ref={focusField}
        value={typed}
        maxLength={PDF_REDACTION_CODE_SET_NAME_MAX_CHARS}
        onChange={(event) => setTyped(event.target.value)}
        className={FIELD}
      />
      <FormButtons save={save} cancel={onCancel} />
    </div>
  );
}

/** A code's words and meaning asked for in place: New code, or Edit on its row. */
function CodeForm({
  label,
  shown,
  onSave,
  onCancel,
}: {
  label: string;
  shown: RedactionCode;
  onSave: (typed: RedactionCode) => void;
  onCancel: () => void;
}) {
  const [code, setCode] = useState(shown.code);
  const [meaning, setMeaning] = useState(shown.meaning);
  const save = () => onSave({ code, meaning });
  return (
    <div
      role="group"
      aria-label={label}
      className="flex flex-col gap-2 py-1"
      onKeyDown={formKeys(save, onCancel)}
    >
      <input
        type="text"
        aria-label="Code"
        ref={focusField}
        value={code}
        maxLength={PDF_REDACTION_CODE_MAX_CHARS}
        onChange={(event) => setCode(event.target.value)}
        className={FIELD}
      />
      <input
        type="text"
        aria-label="Meaning"
        value={meaning}
        maxLength={PDF_REDACTION_CODE_MEANING_MAX_CHARS}
        onChange={(event) => setMeaning(event.target.value)}
        className={FIELD}
      />
      <FormButtons save={save} cancel={onCancel} />
    </div>
  );
}

/** A deletion asked first, in place. */
function Ask({
  body,
  onDelete,
  onCancel,
}: {
  body: string;
  onDelete: () => void;
  onCancel: () => void;
}) {
  return (
    <div role="group" aria-label={body} className="flex flex-wrap items-center gap-2 py-1">
      <span className="min-w-0 flex-1 text-body">{body}</span>
      <button type="button" className={`${BUTTON} text-(--office-error)`} onClick={onDelete}>
        Delete
      </button>
      <button type="button" className={BUTTON} onClick={onCancel}>
        Cancel
      </button>
    </div>
  );
}

export function PdfRedactionCodesDialog({
  open,
  ownerId,
  onClose,
  onUse,
}: {
  open: boolean;
  // Whose sets they are.
  ownerId: string;
  onClose: () => void;
  // The ticked codes as overlay words.
  onUse: (words: string) => void;
}) {
  const { phase, sets } = useRedactionCodeSets(ownerId, open);
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [ticked, setTicked] = useState<ReadonlySet<number>>(new Set());
  const [asking, setAsking] = useState<Asking>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const chosen: RedactionCodeSetRecord | undefined =
    sets.find((kept) => kept.id === chosenId) ?? sets[0];

  const choose = (id: string | null) => {
    setChosenId(id);
    setTicked(new Set());
    setAsking(null);
    setProblem(null);
  };
  const ask = (next: Asking) => {
    setAsking(next);
    setProblem(null);
  };
  /** A change done closes its form; one refused or failed is said and leaves it open. */
  const run = (done: Promise<CodeSetChanged>, after?: () => void) =>
    void done.then((result) => {
      setProblem(result.ok ? null : result.problem);
      if (result.ok) {
        setAsking(null);
        after?.();
      }
    });

  const tickedCodes = chosen ? chosen.codes.filter((_, at) => ticked.has(at)) : [];
  const words = RedactionCodes.overlayWords(tickedCodes);
  const tooLong = tickedCodes.length > 0 && words === null;
  const use = () => {
    if (words === null || tickedCodes.length === 0) return;
    onUse(words);
    onClose();
  };
  const useLabel =
    tickedCodes.length === 0
      ? 'Use codes'
      : `Use ${tickedCodes.length} ${tickedCodes.length === 1 ? 'code' : 'codes'}`;

  const close = () => {
    setAsking(null);
    setProblem(null);
    setTicked(new Set());
    onClose();
  };

  const codeRow = (code: RedactionCode, at: number, inSet: RedactionCodeSetRecord) => {
    if (asking?.kind === 'edit-code' && asking.at === at)
      return (
        <li key={`${at}-edit`}>
          <CodeForm
            label={`Edit ${code.code}`}
            shown={code}
            onSave={(typed) => run(saveCode(ownerId, inSet, at, typed))}
            onCancel={() => ask(null)}
          />
        </li>
      );
    if (asking?.kind === 'delete-code' && asking.at === at)
      return (
        <li key={`${at}-delete`}>
          <Ask
            body={`Delete the code ${code.code}?`}
            onDelete={() => run(deleteCode(ownerId, inSet, at), () => setTicked(new Set()))}
            onCancel={() => ask(null)}
          />
        </li>
      );
    return (
      <li
        key={`${at}-${code.code}`}
        data-redaction-code={code.code}
        className="flex items-start gap-2 py-1"
      >
        <label className="flex min-w-0 flex-1 items-start gap-3 text-body">
          <input
            type="checkbox"
            className="mt-1 size-icon-row shrink-0 accent-(--office-primary)"
            checked={ticked.has(at)}
            onChange={(event) => {
              const next = new Set(ticked);
              if (event.target.checked) next.add(at);
              else next.delete(at);
              setTicked(next);
            }}
          />
          <span className="flex min-w-0 flex-col">
            <span className="text-(--office-ink)">{code.code}</span>
            {code.meaning ? (
              <span className="text-supporting text-(--office-muted)">{code.meaning}</span>
            ) : null}
          </span>
        </label>
        <button
          type="button"
          aria-label={`Edit ${code.code}`}
          className={BUTTON}
          onClick={() => ask({ kind: 'edit-code', at })}
        >
          Edit
        </button>
        <button
          type="button"
          aria-label={`Delete ${code.code}`}
          className={BUTTON}
          onClick={() => ask({ kind: 'delete-code', at })}
        >
          Delete
        </button>
      </li>
    );
  };

  const setsColumn = (
    <section aria-label="Code sets" className="flex min-h-0 flex-col gap-2 sm:w-52 sm:shrink-0">
      <h3 className="text-body font-medium text-(--office-ink)">Sets</h3>
      {sets.length === 0 ? (
        <p className="text-body text-(--office-muted)">{REDACTION_CODES_COPY.none}</p>
      ) : (
        <ul className="flex min-h-0 flex-col overflow-y-auto">
          {sets.map((kept) => (
            <li key={kept.id}>
              <button
                type="button"
                aria-pressed={kept.id === chosen?.id}
                onClick={() => choose(kept.id)}
                className={`${BUTTON} w-full truncate text-left aria-pressed:bg-(--office-pressed) aria-pressed:text-(--office-pressed-ink)`}
              >
                {kept.name}
              </button>
            </li>
          ))}
        </ul>
      )}
      {asking?.kind === 'new-set' ? (
        <NameForm
          label="New set"
          shown=""
          onSave={(typed) => run(makeCodeSet(ownerId, typed), () => setChosenId(null))}
          onCancel={() => ask(null)}
        />
      ) : asking?.kind === 'rename-set' && chosen ? (
        <NameForm
          label={`Rename ${chosen.name}`}
          shown={chosen.name}
          onSave={(typed) => run(renameCodeSet(ownerId, chosen, typed))}
          onCancel={() => ask(null)}
        />
      ) : asking?.kind === 'delete-set' && chosen ? (
        <Ask
          body={`Delete the set ${chosen.name} and its codes?`}
          onDelete={() => run(deleteCodeSet(ownerId, chosen), () => choose(null))}
          onCancel={() => ask(null)}
        />
      ) : (
        <div className="flex flex-wrap gap-1">
          <button type="button" className={BUTTON} onClick={() => ask({ kind: 'new-set' })}>
            New set
          </button>
          <button
            type="button"
            className={BUTTON}
            disabled={!chosen}
            onClick={() => ask({ kind: 'rename-set' })}
          >
            Rename set
          </button>
          <button
            type="button"
            className={BUTTON}
            disabled={!chosen}
            onClick={() => ask({ kind: 'delete-set' })}
          >
            Delete set
          </button>
        </div>
      )}
    </section>
  );

  const codesColumn = chosen ? (
    <section
      aria-label={`Codes in ${chosen.name}`}
      className="flex min-h-0 min-w-0 flex-1 flex-col gap-2"
    >
      <h3 className="truncate text-body font-medium text-(--office-ink)">{chosen.name}</h3>
      <ul className="flex min-h-0 flex-col overflow-y-auto">
        {chosen.codes.map((code, at) => codeRow(code, at, chosen))}
      </ul>
      {asking?.kind === 'new-code' ? (
        <CodeForm
          label="New code"
          shown={{ code: '', meaning: '' }}
          onSave={(typed) => run(saveCode(ownerId, chosen, null, typed))}
          onCancel={() => ask(null)}
        />
      ) : (
        <div>
          <button type="button" className={BUTTON} onClick={() => ask({ kind: 'new-code' })}>
            New code
          </button>
        </div>
      )}
      {tooLong ? (
        <p role="alert" className="text-body text-(--office-error)">
          {REDACTION_CODES_COPY.tooLong}
        </p>
      ) : null}
    </section>
  ) : null;

  return (
    <OfficeDialog
      open={open}
      onClose={close}
      title="Redaction codes"
      wide
      primary={{
        label: useLabel,
        onPress: use,
        disabled: words === null || tickedCodes.length === 0,
      }}
    >
      {phase === 'failed' ? (
        <div className="flex flex-col items-start gap-3">
          <p role="alert" className="text-body">
            {REDACTION_CODES_COPY.readFailed}
          </p>
          <button
            type="button"
            className={`${BUTTON} border border-(--office-line)`}
            onClick={() => retryRedactionCodeSets(ownerId)}
          >
            Try again
          </button>
        </div>
      ) : phase !== 'ready' && sets.length === 0 ? (
        <p role="status" className="text-body text-(--office-muted)">
          {REDACTION_CODES_COPY.reading}
        </p>
      ) : (
        <div className="flex min-h-0 flex-col gap-6 overflow-y-auto sm:max-h-[60vh] sm:flex-row">
          {setsColumn}
          {codesColumn}
        </div>
      )}
      {problem ? (
        <p role="alert" className="pt-3 text-body text-(--office-error)">
          {problem}
        </p>
      ) : null}
    </OfficeDialog>
  );
}
