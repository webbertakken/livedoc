// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChecklistEditor, DebouncedText, LabelsEditor } from './item-field-editors';
import { createUnsentTexts, UnsentTextsContext, type UnsentTexts } from './unsent-text';

// docs/specs/026-plan/plan-board.md "Open an item": text typed in the panel and not yet saved is kept on the notice
// when someone else trashes or deletes the card, and never sent to the gone card.
afterEach(cleanup);

const within = (unsent: UnsentTexts, node: ReactNode) =>
  render(<UnsentTextsContext.Provider value={unsent}>{node}</UnsentTextsContext.Provider>);

describe('the item panel fields, unsent text', () => {
  it('notes typing a text field has not saved, and forgets it once saved', () => {
    const unsent = createUnsentTexts();
    within(
      unsent,
      <DebouncedText id="t" label="Title" value="Old" disabled={false} onSave={() => true} />,
    );
    const box = screen.getByLabelText('Title');
    fireEvent.change(box, { target: { value: 'Typed' } });
    fireEvent.blur(box);
    fireEvent.change(box, { target: { value: 'Typed more' } });
    expect(unsent.take()).toEqual([{ label: 'Title', text: 'Typed more' }]);
  });

  it('names a text field with no label by its placeholder', () => {
    const unsent = createUnsentTexts();
    within(
      unsent,
      <DebouncedText
        id="d"
        placeholder="Description"
        value=""
        disabled={false}
        onSave={() => true}
      />,
    );
    fireEvent.change(screen.getByPlaceholderText('Description'), { target: { value: 'Why' } });
    expect(unsent.take()).toEqual([{ label: 'Description', text: 'Why' }]);
  });

  it('sends nothing to a card that is gone when the field goes', () => {
    const unsent = createUnsentTexts();
    const onSave = vi.fn(() => true);
    const { unmount } = within(
      unsent,
      <DebouncedText id="t" label="Title" value="Old" disabled={false} onSave={onSave} />,
    );
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Typed fast' } });
    unsent.take();
    unmount();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('notes a label and a checklist step being typed, and a step being changed', () => {
    const unsent = createUnsentTexts();
    within(
      unsent,
      <>
        <LabelsEditor id="labels" value={[]} disabled={false} onSave={() => true} />
        <ChecklistEditor
          value={[{ text: 'First', done: false }]}
          disabled={false}
          onSave={() => true}
        />
      </>,
    );
    const labelBox =
      document.querySelector<HTMLInputElement>('#labels') ?? screen.getAllByRole('textbox')[0]!;
    fireEvent.change(labelBox, { target: { value: 'urgent' } });
    fireEvent.change(screen.getByLabelText('Step 1'), { target: { value: 'First, then' } });
    fireEvent.change(screen.getByPlaceholderText(/add a step/i), { target: { value: 'Second' } });
    expect(unsent.take()).toEqual(
      expect.arrayContaining([
        { label: 'Label', text: 'urgent' },
        { label: 'Step 1', text: 'First, then' },
        { label: 'Checklist item', text: 'Second' },
      ]),
    );
  });
});
