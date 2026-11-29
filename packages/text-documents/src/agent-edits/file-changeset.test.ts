import { describe, expect, it } from 'vitest';
import { writeMarkdown } from '../exports/markdown';
import { readMarkdownImport } from '../imports/markdown';
import { readLiveDocument } from '../live/live-read';
import { readLiveReport } from '../live/live-report';
import { ReportBuilder } from '../report';
import { TextDocumentState } from '../text-document-state';
import { applyFileChangeset } from './file-changeset';
import { revertTextChangeset } from './revert';
import { UndoSteps } from '../versions/undo-step';

// docs/specs/027-repositories/native-files.md "A text document": only the file moved, so its whole model replaces the
// tab's state as one changeset, reverted as any changeset is.

const modelOf = (markdown: string) => readMarkdownImport(markdown, new ReportBuilder());
const stateOf = (markdown: string): Uint8Array[] => [
  TextDocumentState.fromDocument(modelOf(markdown)),
];
const markdownOf = (state: readonly Uint8Array[]) =>
  writeMarkdown(readLiveDocument(TextDocumentState.load(state), 'odf'));

const BASE = stateOf('# Plan\n\nHello world.\n\n| Name | Role |\n| --- | --- |\n| Ada | Lead |\n');

describe('applyFileChangeset', () => {
  it('makes the state read as the file, tables and formatting included', () => {
    const file = modelOf(
      '# Plan v2\n\nHello **bold** world.\n\n| Name |\n| --- |\n| Bo |\n\nA new paragraph.\n',
    );
    const result = applyFileChangeset({
      state: BASE,
      document: file,
      imported: null,
      format: 'odf',
    });
    expect(result.ok).toBe(true);
    expect(result.results).toEqual([`replaced ¶1..¶${file.body.length}`]);
    expect(markdownOf([...BASE, result.update!])).toBe(writeMarkdown(file));
  });

  it('says ¶1 alone for a one-paragraph file', () => {
    const file = modelOf('Only this.');
    const result = applyFileChangeset({
      state: BASE,
      document: file,
      imported: null,
      format: 'odf',
    });
    expect(result.results).toEqual(['replaced ¶1']);
  });

  it('is undone by its revert, restoring the state before it', () => {
    const file = modelOf('Something else entirely.');
    const result = applyFileChangeset({
      state: BASE,
      document: file,
      imported: null,
      format: 'odf',
    });
    const after = [...BASE, result.update!];
    const revert = revertTextChangeset(after, UndoSteps.encode(result.step), result.threads)!;
    expect(markdownOf([...after, revert])).toBe(markdownOf(BASE));
  });

  it('records what reading the file dropped and kept', () => {
    const imported = { type: 'fodt', dropped: [], kept: null };
    const result = applyFileChangeset({
      state: BASE,
      document: modelOf('A.'),
      imported,
      format: 'odf',
    });
    const report = readLiveReport(TextDocumentState.load([...BASE, result.update!]));
    expect(report.imported).toEqual(imported);
  });
});

describe('applyFileChangeset, unchanged', () => {
  it('changes nothing for a file that reads as the state already does', () => {
    const same = modelOf(
      '# Plan\n\nHello world.\n\n| Name | Role |\n| --- | --- |\n| Ada | Lead |\n',
    );
    const result = applyFileChangeset({
      state: BASE,
      document: same,
      imported: null,
      format: 'odf',
    });
    expect(result.update).toBeNull();
    expect(UndoSteps.isEmpty(result.step)).toBe(true);
  });
});
