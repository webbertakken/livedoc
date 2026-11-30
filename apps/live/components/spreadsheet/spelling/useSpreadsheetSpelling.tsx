'use client';

// Tools › Spelling (docs/specs/029-sheets/settings.md "Spelling"): Spell Check's card walking the shown sheets' misspelt
// words from the active cell, each selected in its cell (its sheet shown), with Change, Ignore and Add to Dictionary,
// Previous and Next; and the Personal Dictionary dialog the text documents share. A locale with no shipped dictionary
// is told so in the card.
import { useCallback, useRef, useState } from 'react';
import { cellKey, type GridRange } from '@livedoc/sheets';
import { lazyPart } from '@/lib/lazy-part';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import {
  PersonalDictionary,
  readPersonalDictionary,
  savePersonalDictionary,
} from '@/lib/spelling/personal-dictionary';
import { spellingChecker, type SpellingChecker } from '@/lib/spelling/spelling-checker';
import { spellingLanguageFor } from '@/lib/spelling/spelling-languages';
import {
  changedText,
  nextMisspelling,
  walkOrder,
  type SpellMisspelling,
  type SpellPlace,
  type SpellSheet,
} from '@/lib/spreadsheet/spell-check-walk';
import { track } from '@/lib/telemetry';
import { useSheetController } from '@/components/sheets/sheet-controller';
import { useSheetNavigation } from '@/components/sheets/sheet-navigation';
import type { SheetActions } from '@/components/sheets/useSheetActions';
import type { SpellingCardWords } from '@/components/office/OfficeSpellingCard';
import { useSpellCheck } from './spell-check-state';

// Drawn only when asked for: loaded on first use (performance.md "Loaded on first use").
const OfficeSpellingCard = lazyPart('OfficeSpellingCard', () =>
  import('@/components/office/OfficeSpellingCard').then((m) => m.OfficeSpellingCard),
);
const OfficePersonalDictionaryDialog = lazyPart('OfficePersonalDictionaryDialog', () =>
  import('@/components/office/OfficePersonalDictionaryDialog').then(
    (m) => m.OfficePersonalDictionaryDialog,
  ),
);

export const SPELL_CHECK_ITEM = 'spell-check';
export const PERSONAL_DICTIONARY_ITEM = 'personal-dictionary';

/** The card's words, as Google Sheets' Spell Check has them (settings.md "Spelling"). */
export const SPELL_CHECK_WORDS: SpellingCardWords = {
  title: 'Spell Check',
  accept: 'Change',
  add: 'Add to Dictionary',
};

/** What the card says while it looks for the first misspelling (default copy). */
export const SPELL_CHECK_LOOKING = 'Checking spelling…';

/** What the card says for a locale with no shipped dictionary (default copy). */
export function spellCheckUnavailable(locale: string): string {
  const [language = locale] = locale.split(/[-_]/);
  const name = new Intl.DisplayNames(['en'], { type: 'language' }).of(language) ?? language;
  return `Spell check isn't available in ${name}.`;
}

export function useSpreadsheetSpelling({
  ownerId,
  actions,
  checker = spellingChecker(),
}: {
  /** The person: the personal dictionary follows their account, else this browser. */
  ownerId: string | null;
  actions: SheetActions;
  checker?: SpellingChecker;
}) {
  const c = useSheetController();
  const state = useSpellCheck();
  const openSheetAt = useSheetNavigation();
  const [dictionaryOpen, setDictionaryOpen] = useState(false);
  const [personal, setPersonal] = useState(readPersonalDictionary);
  const [suggestions, setSuggestions] = useState<{ word: string; list: readonly string[] }>({
    word: '',
    list: [],
  });
  const runs = useRef(0);
  const language = spellingLanguageFor(c.locale);

  const go = useCallback(
    (m: SpellMisspelling) => {
      const range: GridRange = { r1: m.r, c1: m.c, r2: m.r, c2: m.c };
      if (m.sheetId === c.sheet.id) actions.goTo(range);
      else openSheetAt?.(m.sheetId, range);
    },
    [c.sheet.id, actions, openSheetAt],
  );

  // Looks for the next misspelling after `offset` in the cell at `from`; `alsoSkip` is a word just set aside.
  const walk = useCallback(
    async (from: SpellPlace, offset: number, alsoSkip?: string) => {
      if (!state || !language) return;
      const run = ++runs.current;
      state.look();
      const byTab = new Map(c.workbook.sheetList().map((s) => [s.tabId, s]));
      const sheets: SpellSheet[] = state.shownTabIds.flatMap((t) => byTab.get(t) ?? []);
      const order = walkOrder(sheets, from);
      const first = order[0];
      const atFrom = first?.sheetId === from.sheetId && first.r === from.r && first.c === from.c;
      const words = readPersonalDictionary();
      const found = await nextMisspelling(
        order,
        atFrom ? offset : 0,
        (asked) => checker.check(language, asked),
        (w) => w === alsoSkip || state.ignored.has(w) || PersonalDictionary.has(words, w),
      );
      if (run !== runs.current) return;
      debugLog('[sheet-spelling] next', { found: !!found, language, cells: order.length });
      state.show(found);
      if (!found) return;
      go(found);
      const list = await checker.suggest(language, found.word);
      if (run === runs.current) setSuggestions({ word: found.word, list });
    },
    [state, language, c.workbook, checker, go],
  );

  const startCheck = () => {
    if (!state) return;
    track('Spreadsheet', 'Opened', 'SpellCheck');
    debugLog('[sheet-spelling] opened', { language: language ?? 'none', locale: c.locale });
    state.start();
    const { r, c: col } = c.selectionNow().active;
    void walk({ sheetId: c.sheet.id, r, c: col }, 0);
  };

  const current = state?.current ?? null;
  const after = (m: SpellMisspelling, offset: number, skip?: string) =>
    void walk({ sheetId: m.sheetId, r: m.r, c: m.c }, offset, skip);

  const change = (by: string) => {
    if (!current) return;
    const sheet = c.workbook.sheet(current.sheetId);
    const rowId = sheet?.layout.rows[current.r];
    const colId = sheet?.layout.cols[current.c];
    const input = rowId && colId ? sheet.cells.get(cellKey(rowId, colId))?.input : undefined;
    const next = input && 's' in input ? changedText(input.s, current, by) : null;
    // The word is no longer where it was: left alone, and the walk moves on.
    if (!next || !rowId || !colId) {
      debugLog('[sheet-spelling] word moved', { r: current.r, c: current.c });
      return after(current, current.to);
    }
    const written = c.writeAll(
      [
        {
          sheetId: current.sheetId,
          write: { kind: 'cells', cells: [{ r: rowId, c: colId, i: { s: next } }] },
        },
      ],
      'Cell',
    );
    // A refused write is said by the store's own toast; the word stays.
    if (!written) return debugLog('[sheet-spelling] change refused', { r: current.r });
    track('Spreadsheet', 'Changed', 'SpellingChange');
    debugLog('[sheet-spelling] changed', { r: current.r, c: current.c });
    after(current, current.from + by.length);
  };

  const ignore = () => {
    if (!current || !state) return;
    state.ignore(current.word);
    after(current, current.to, current.word);
  };

  const addWord = (word: string) => {
    const added = PersonalDictionary.add(readPersonalDictionary(), word);
    if (!added.ok) return added.refusal;
    savePersonalDictionary(added.dictionary, ownerId);
    setPersonal(added.dictionary);
    return null;
  };

  const add = () => {
    if (!current) return;
    addWord(current.word);
    after(current, current.to, current.word);
  };

  const close = () => {
    runs.current++;
    state?.close();
    c.focusGrid();
  };

  const bound: OfficeActions = {
    ...(state && c.canEdit ? { [SPELL_CHECK_ITEM]: { run: startCheck } } : {}),
    [PERSONAL_DICTIONARY_ITEM]: {
      run: () => {
        setPersonal(readPersonalDictionary());
        setDictionaryOpen(true);
      },
    },
  };

  const shown =
    current && suggestions.word === current.word
      ? { word: current.word, suggestions: suggestions.list }
      : current
        ? { word: current.word, suggestions: [] }
        : null;
  const card = state?.open ? (
    <OfficeSpellingCard
      words={SPELL_CHECK_WORDS}
      notice={
        !language
          ? spellCheckUnavailable(c.locale)
          : state.looking && !current
            ? SPELL_CHECK_LOOKING
            : undefined
      }
      current={shown}
      onAccept={change}
      onIgnore={ignore}
      onAdd={add}
      onNext={() => current && after(current, current.to)}
      onPrevious={() => {
        const last = state.back();
        if (last) go(last);
      }}
      onClose={close}
    />
  ) : null;

  const dialog = dictionaryOpen ? (
    <OfficePersonalDictionaryDialog
      title="Personal Dictionary"
      words={personal.words}
      onAdd={addWord}
      onRemove={(word) => {
        const next = PersonalDictionary.remove(readPersonalDictionary(), word);
        savePersonalDictionary(next, ownerId);
        setPersonal(next);
      }}
      onClose={() => {
        setDictionaryOpen(false);
        c.focusGrid();
      }}
    />
  ) : null;

  return { actions: bound, card, dialog };
}
