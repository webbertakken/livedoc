// @vitest-environment jsdom
// docs/specs/034-text-documents/text-and-paragraphs.md "Tab stops": the Tab stops dialog, the ruler markers' full-size
// equivalent: a list box of the stops, fields for a stop and the default interval, Set, Remove, Clear all, each said
// politely; nothing changes until Apply.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { TabStop } from '@livedoc/text-documents';
import type { TabStopsReading } from '@/lib/text-document/text-document-tab-stops';
import { TextDocumentTabStopsDialog } from './TextDocumentTabStopsDialog';

const right: TabStop = { position: 72, align: 'end', leader: 'dot' };
const left: TabStop = { position: 36, align: 'start' };

function setup(reading: Partial<TabStopsReading> = {}, unit: 'cm' | 'in' = 'in') {
  const onApply = vi.fn();
  const onClose = vi.fn();
  render(
    <TextDocumentTabStopsDialog
      open
      reading={{ stops: [left, right], differ: false, interval: 36, ...reading }}
      unit={unit}
      onApply={onApply}
      onClose={onClose}
    />,
  );
  const list = screen.getByRole('listbox', { name: 'Tab stops' });
  const field = (name: string) => screen.getByRole('textbox', { name: `${name} (${unit})` });
  const select = (name: string) => screen.getByRole<HTMLSelectElement>('combobox', { name });
  const button = (name: string) => screen.getByRole('button', { name });
  const status = () => screen.getByRole('status').textContent;
  const options = () =>
    within(list)
      .queryAllByRole('option')
      .map((o) => o.textContent);
  return { onApply, onClose, list, field, select, button, status, options };
}

describe('TextDocumentTabStopsDialog', () => {
  it('lists the stops in words, and says when there are none or the paragraphs differ', () => {
    const { options } = setup();
    expect(options()).toEqual(['0.5 in, Left', '1 in, Right, dots leader']);
    expect(screen.queryByText(/different tab stops/)).toBeNull();
  });

  it('says No tab stops, and that the paragraphs differ', () => {
    setup({ stops: [], differ: true });
    expect(screen.getByText('No tab stops')).toBeTruthy();
    expect(
      screen.getByText('The paragraphs have different tab stops. Apply gives them these.'),
    ).toBeTruthy();
  });

  it('is one keyboard stop: Up and Down choose a stop and fill the fields, Delete removes it', () => {
    const { list, field, select, status, options } = setup();
    expect(list.tabIndex).toBe(0);
    fireEvent.keyDown(list, { key: 'ArrowDown' });
    expect(list.getAttribute('aria-activedescendant')).toBe(
      within(list).getAllByRole('option')[0]!.id,
    );
    fireEvent.keyDown(list, { key: 'ArrowDown' });
    expect((field('Position') as HTMLInputElement).value).toBe('1');
    expect(select('Alignment').value).toBe('end');
    expect(select('Leader').value).toBe('dot');
    expect(within(list).getAllByRole('option')[1]!.getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(list, { key: 'ArrowUp' });
    expect((field('Position') as HTMLInputElement).value).toBe('0.5');
    fireEvent.keyDown(list, { key: 'Delete' });
    expect(options()).toEqual(['1 in, Right, dots leader']);
    expect(status()).toBe('Tab stop removed');
  });

  it('sets a stop, changing one at the same place, and says so', () => {
    const { field, select, button, status, options } = setup();
    fireEvent.change(field('Position'), { target: { value: '2' } });
    fireEvent.change(select('Alignment'), { target: { value: 'center' } });
    fireEvent.change(select('Leader'), { target: { value: 'hyphen' } });
    fireEvent.click(button('Set'));
    expect(options()).toEqual([
      '0.5 in, Left',
      '1 in, Right, dots leader',
      '2 in, Centre, hyphens leader',
    ]);
    expect(status()).toBe('Tab stop set at 2 in, Centre');
    fireEvent.change(field('Position'), { target: { value: '1' } });
    fireEvent.change(select('Alignment'), { target: { value: 'start' } });
    fireEvent.change(select('Leader'), { target: { value: '' } });
    fireEvent.click(button('Set'));
    expect(options()).toEqual(['0.5 in, Left', '1 in, Left', '2 in, Centre, hyphens leader']);
  });

  it('sets the stop typed with Enter in Position, applying nothing', () => {
    const { field, options, onApply } = setup();
    fireEvent.change(field('Position'), { target: { value: '3' } });
    fireEvent.keyDown(field('Position'), { key: 'Enter' });
    expect(options()).toContain('3 in, Left');
    expect(onApply).not.toHaveBeenCalled();
  });

  it('refuses a position out of range, a blank one, and a stop past the most', () => {
    const { field, button } = setup();
    fireEvent.change(field('Position'), { target: { value: '30' } });
    expect(screen.getByText('Enter a number from 0 to 22.')).toBeTruthy();
    expect((button('Set') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(field('Position'), { target: { value: '' } });
    expect((button('Set') as HTMLButtonElement).disabled).toBe(true);
  });

  it('says a paragraph holds at most 64 stops', () => {
    const full = Array.from({ length: 64 }, (_, i) => ({
      position: i + 1,
      align: 'start' as const,
    }));
    const { field, button, status } = setup({ stops: full });
    fireEvent.change(field('Position'), { target: { value: '10' } });
    fireEvent.click(button('Set'));
    expect(status()).toBe('A paragraph holds at most 64 tab stops.');
  });

  it('clears every stop, and Remove takes the chosen one away', () => {
    const { list, button, status, options } = setup();
    expect((button('Remove') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.keyDown(list, { key: 'End' });
    fireEvent.click(button('Remove'));
    expect(options()).toEqual(['0.5 in, Left']);
    fireEvent.click(button('Clear all'));
    expect(options()).toEqual([]);
    expect(status()).toBe('Every tab stop cleared');
    expect(screen.getByText('No tab stops')).toBeTruthy();
  });

  it('chooses a stop with a press, as the keyboard does', () => {
    const { list, field } = setup();
    fireEvent.click(within(list).getAllByRole('option')[1]!);
    expect((field('Position') as HTMLInputElement).value).toBe('1');
    fireEvent.keyDown(list, { key: 'Home' });
    expect((field('Position') as HTMLInputElement).value).toBe('0.5');
  });

  it('applies the list and the default interval in points; a zero interval is refused', () => {
    const { field, button, onApply } = setup({}, 'cm');
    fireEvent.change(field('Default tab stops'), { target: { value: '0' } });
    expect(screen.getByText('Enter a number from 0.01 to 55.88.')).toBeTruthy();
    expect((button('Apply') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(field('Default tab stops'), { target: { value: '2.54' } });
    fireEvent.click(button('Apply'));
    expect(onApply).toHaveBeenCalledWith({ stops: [left, right], interval: 72 });
  });

  it('keeps the interval as it was when its field is left as shown', () => {
    const { button, onApply } = setup({ interval: 36 }, 'cm');
    fireEvent.click(button('Apply'));
    expect(onApply).toHaveBeenCalledWith({ stops: [left, right], interval: 36 });
  });

  it('changes nothing on Cancel', () => {
    const { button, onApply, onClose } = setup();
    fireEvent.click(button('Clear all'));
    fireEvent.click(button('Cancel'));
    expect(onApply).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });
});
