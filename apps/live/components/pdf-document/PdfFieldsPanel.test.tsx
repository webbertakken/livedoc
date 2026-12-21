// @vitest-environment jsdom
// docs/specs/035-pdf-documents/fields.md "The Fields panel": every field once in tab order, its type and state; Still
// to fill while a required field is empty; the count of scripts not run; a press goes to the field; reading, none and
// failed said.
import { fireEvent, render, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { FieldBehaviour, type FieldValue, type PageField } from '@livedoc/pdf-documents';
import type { PdfCalculationOrder } from '@/lib/pdf-document/usePdfCalculationOrder';
import { CALCULATION_ORDER_COPY } from './PdfCalculationOrderList';
import { FIELDS_COPY, PdfFieldsPanel } from './PdfFieldsPanel';
import { FIELDS_MORE_LABEL } from './PdfFieldsMore';
import { DETECT_LIST_COPY } from './PdfFieldDetectionList';
import type { PdfFieldDetection } from '@/lib/pdf-document/usePdfFieldDetection';
import type { PdfFieldProposal } from '@/lib/pdf-document/pdf-field-detection';

const field = (name: string, rest: Partial<PageField> = {}): PageField => ({
  name,
  type: 'text',
  rect: [0, 0, 10, 10],
  value: '',
  on: null,
  onValue: '',
  options: [],
  label: '',
  readOnly: false,
  required: false,
  hidden: false,
  visibility: 'visible',
  id: null,
  multiline: false,
  comb: false,
  maxLength: 0,
  password: false,
  severalChoices: false,
  signed: false,
  ownValue: false,
  behaviour: FieldBehaviour.none(),
  ...rest,
});
const scripted = FieldBehaviour.read({
  keystroke: '',
  format: 'event.value = 1;',
  validate: '',
  calculate: '',
});

const PAGES = [
  [field('name', { label: 'Your name', required: true }), field('town', { value: 'Delft' })],
  [field('a', { behaviour: scripted }), field('b', { behaviour: scripted })],
];

const panel = (
  read: Parameters<typeof PdfFieldsPanel>[0]['read'],
  filled = new Map<string, FieldValue>(),
) => {
  const onGo = vi.fn();
  return { onGo, ...render(<PdfFieldsPanel read={read} filled={filled} onGo={onGo} />) };
};

describe('the Fields panel', () => {
  it('lists every field with its type and state, the required ones still to fill at the head', () => {
    const view = panel({ fields: PAGES, failed: false });
    const all = view.getByRole('list', { name: 'All fields' });
    expect([...all.querySelectorAll('button')].map((row) => row.textContent)).toEqual([
      'Your nameText · Empty · Required',
      'townText · Filled',
      'aText · Empty',
      'bText · Empty',
    ]);
    const still = view.getByRole('list', { name: 'Still to fill, 1 field' });
    expect(still.textContent).toContain('Your name');
    expect(
      view.getByText('2 fields have a custom script, which LiveDoc doesn’t run.'),
    ).toBeTruthy();
  });

  it('drops Still to fill once its fields are filled', () => {
    const view = panel(
      { fields: PAGES, failed: false },
      new Map([['name', { field: 'name', value: 'Ada', by: 'Ada', at: Date.now() }]]),
    );
    expect(view.queryByRole('list', { name: /Still to fill/ })).toBeNull();
  });

  it('goes to a field pressed', () => {
    const view = panel({ fields: PAGES, failed: false });
    fireEvent.click(view.getByRole('button', { name: /^town/ }));
    expect(view.onGo).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'town', page: 0, at: 1 }),
    );
  });

  it('says one script in the singular', () => {
    const view = panel({ fields: [[field('a', { behaviour: scripted })]], failed: false });
    expect(view.getByText('1 field has a custom script, which LiveDoc doesn’t run.')).toBeTruthy();
  });

  it('says while it reads, where there are none, and where they could not be read', () => {
    expect(panel({ fields: null, failed: false }).getByRole('status').textContent).toBe(
      FIELDS_COPY.reading,
    );
    expect(panel({ fields: [[], []], failed: false }).getByText(FIELDS_COPY.none)).toBeTruthy();
    expect(panel({ fields: null, failed: true }).getByRole('alert').textContent).toBe(
      FIELDS_COPY.failed,
    );
  });
});

// building-fields.md "Tab order and calculation order": By hand.
describe('the Fields panel while fields are built', () => {
  const reorder = {
    can: vi.fn(
      (row: { name: string }, way: 'up' | 'down') => !(row.name === 'name' && way === 'up'),
    ),
    move: vi.fn(),
  };
  const draw = () =>
    render(
      <PdfFieldsPanel
        read={{ fields: PAGES, failed: false }}
        filled={new Map()}
        onGo={vi.fn()}
        reorder={reorder}
      />,
    );

  it('moves a row’s field up or down its page’s order, dimmed where it cannot', () => {
    const view = draw();
    const up = view.getByRole('button', { name: FIELDS_COPY.moveUp('Your name') });
    expect(up).toHaveProperty('disabled', true);
    fireEvent.click(view.getByRole('button', { name: FIELDS_COPY.moveDown('Your name') }));
    expect(reorder.move).toHaveBeenCalledWith(expect.objectContaining({ name: 'name' }), 'down');
  });

  it('moves a focused row’s field by ⌥↑ and ⌥↓', () => {
    const view = draw();
    const row = view.container.querySelector<HTMLElement>('[data-pdf-fields-row="town"]')!;
    fireEvent.keyDown(row, { key: 'ArrowUp', altKey: true });
    expect(reorder.move).toHaveBeenLastCalledWith(expect.objectContaining({ name: 'town' }), 'up');
  });

  it('offers no moves while fields are not built', () => {
    const view = render(
      <PdfFieldsPanel read={{ fields: PAGES, failed: false }} filled={new Map()} onGo={vi.fn()} />,
    );
    expect(view.queryByRole('button', { name: FIELDS_COPY.moveUp('Your name') })).toBeNull();
  });
});

// building-fields.md "Tab order and calculation order": The calculation order's list.
describe('the Fields panel’s calculation order', () => {
  const order = (over: Partial<PdfCalculationOrder> = {}): PdfCalculationOrder => ({
    open: false,
    setOpen: vi.fn(),
    rows: null,
    can: vi.fn((name: string, way: 'up' | 'down') => !(name === 'town' && way === 'up')),
    move: vi.fn(),
    ...over,
  });
  const draw = (calculation: PdfCalculationOrder, onGo = vi.fn()) =>
    render(
      <PdfFieldsPanel
        read={{ fields: PAGES, failed: false }}
        filled={new Map()}
        onGo={onGo}
        calculation={calculation}
      />,
    );

  it('opens from More ▸ Calculation order while fields are built', () => {
    const calculation = order();
    const view = draw(calculation);
    fireEvent.click(view.getByRole('button', { name: FIELDS_MORE_LABEL }));
    fireEvent.click(view.getByRole('menuitem', { name: /Calculation order/ }));
    expect(calculation.setOpen).toHaveBeenCalledWith(true);
  });

  it('offers no More while fields are not built', () => {
    const view = render(
      <PdfFieldsPanel read={{ fields: PAGES, failed: false }} filled={new Map()} onGo={vi.fn()} />,
    );
    expect(view.queryByRole('button', { name: FIELDS_MORE_LABEL })).toBeNull();
  });

  it('lists the order, flags a field read later, moves rows and goes to a field', () => {
    const onGo = vi.fn();
    const calculation = order({
      open: true,
      rows: [
        { name: 'town', later: 'name' },
        { name: 'name', later: null },
      ],
    });
    const view = draw(calculation, onGo);
    expect(view.getByRole('list', { name: CALCULATION_ORDER_COPY.title })).toBeTruthy();
    expect(view.getByText(CALCULATION_ORDER_COPY.later('name'))).toBeTruthy();
    expect(
      view.getByRole('button', { name: CALCULATION_ORDER_COPY.moveUp('town') }),
    ).toHaveProperty('disabled', true);
    fireEvent.click(view.getByRole('button', { name: CALCULATION_ORDER_COPY.moveDown('town') }));
    expect(calculation.move).toHaveBeenCalledWith('town', 'down');
    const row = view.container.querySelector<HTMLElement>('[data-pdf-calculation-row="name"]')!;
    fireEvent.keyDown(row, { key: 'ArrowUp', altKey: true });
    expect(calculation.move).toHaveBeenLastCalledWith('name', 'up');
    fireEvent.click(row);
    expect(onGo).toHaveBeenCalledWith(expect.objectContaining({ name: 'name' }));
    fireEvent.click(view.getByRole('button', { name: CALCULATION_ORDER_COPY.back }));
    expect(calculation.setOpen).toHaveBeenCalledWith(false);
  });

  it('says while it reads and where nothing is calculated', () => {
    const reading = draw(order({ open: true }));
    expect(reading.getByRole('status').textContent).toBe(CALCULATION_ORDER_COPY.reading);
    reading.unmount();
    const none = draw(order({ open: true, rows: [] }));
    expect(none.getByText(CALCULATION_ORDER_COPY.none)).toBeTruthy();
  });
});

// building-fields.md "Detecting fields": More ▸ Detect fields, on a form with fields or none; the proposals listed with
// their tick, name, type and Dismiss; a name that cannot be made said; Add fields, its count a badge, and Cancel.
describe('the Fields panel’s Detect fields', () => {
  const proposal = (key: string, name: string, over: Partial<PdfFieldProposal> = {}) => ({
    key,
    page: 0,
    type: 'text' as const,
    rect: [72, 500, 272, 518] as const,
    name,
    comb: null,
    option: '',
    ticked: true,
    ...over,
  });
  const detecting = (over: Partial<PdfFieldDetection> = {}): PdfFieldDetection => ({
    open: false,
    reading: false,
    start: vi.fn(),
    cancel: vi.fn(),
    proposals: [],
    problems: new Map(),
    notes: [],
    cut: false,
    change: vi.fn(),
    dismiss: vi.fn(),
    adding: 0,
    add: vi.fn(),
    onPage: () => [],
    ...over,
  });

  it('starts from More on a form with no fields', () => {
    const detection = detecting();
    const view = render(
      <PdfFieldsPanel
        read={{ fields: [[]], failed: false }}
        filled={new Map()}
        onGo={vi.fn()}
        detection={detection}
      />,
    );
    expect(view.getByText(FIELDS_COPY.none)).toBeTruthy();
    fireEvent.click(view.getByRole('button', { name: FIELDS_MORE_LABEL }));
    fireEvent.click(view.getByRole('menuitem', { name: /Detect fields/ }));
    expect(detection.start).toHaveBeenCalled();
  });

  it('lists a radio button proposed with what it stands for, its type among three', () => {
    // building-fields.md "Detecting fields": "a radio button's row says what it stands for under its name".
    const detection = detecting({
      open: true,
      proposals: [proposal('d0', 'Size', { type: 'radio', option: 'M' })],
      adding: 1,
    });
    const view = render(
      <PdfFieldsPanel
        read={{ fields: PAGES, failed: false }}
        filled={new Map()}
        onGo={vi.fn()}
        detection={detection}
      />,
    );
    expect(view.getByText(DETECT_LIST_COPY.option('M'))).toBeTruthy();
    const type = view.getByRole('combobox', {
      name: DETECT_LIST_COPY.type('Size'),
    });
    expect(
      within(type)
        .getAllByRole('option')
        .map(({ textContent }) => textContent),
    ).toEqual(['Text field', 'Tick box', 'Radio button']);
    fireEvent.change(type, { target: { value: 'text' } });
    expect(detection.change).toHaveBeenCalledWith('d0', { type: 'text' });
  });

  it('lists the proposals, each changed, dismissed or gone to, and adds or cancels', () => {
    const onGoToPage = vi.fn();
    const detection = detecting({
      open: true,
      proposals: [proposal('d0', 'Name'), proposal('d1', 'Tick box 1', { type: 'tick-box' })],
      problems: new Map([['d0', 'Taken.']]),
      notes: ['Page 2 is a scan, so no blanks were read on it.'],
      adding: 0,
    });
    const view = render(
      <PdfFieldsPanel
        read={{ fields: PAGES, failed: false }}
        filled={new Map()}
        onGo={vi.fn()}
        onGoToPage={onGoToPage}
        detection={detection}
      />,
    );
    expect(view.getByText('Page 2 is a scan, so no blanks were read on it.')).toBeTruthy();
    expect(view.getByText('Taken.')).toBeTruthy();
    fireEvent.click(view.getByRole('checkbox', { name: DETECT_LIST_COPY.tick('Name') }));
    expect(detection.change).toHaveBeenCalledWith('d0', { ticked: false });
    fireEvent.change(view.getAllByRole('textbox', { name: DETECT_LIST_COPY.name(1) })[0]!, {
      target: { value: 'Surname' },
    });
    expect(detection.change).toHaveBeenCalledWith('d0', { name: 'Surname' });
    fireEvent.change(view.getByRole('combobox', { name: DETECT_LIST_COPY.type('Name') }), {
      target: { value: 'tick-box' },
    });
    expect(detection.change).toHaveBeenCalledWith('d0', { type: 'tick-box' });
    fireEvent.click(view.getByRole('button', { name: DETECT_LIST_COPY.dismiss('Tick box 1') }));
    expect(detection.dismiss).toHaveBeenCalledWith('d1');
    fireEvent.click(view.getAllByRole('button', { name: DETECT_LIST_COPY.go(1) })[0]!);
    expect(onGoToPage).toHaveBeenCalledWith(0);
    expect(view.getByRole('button', { name: DETECT_LIST_COPY.adding(0) })).toHaveProperty(
      'disabled',
      true,
    );
    fireEvent.click(view.getByRole('button', { name: DETECT_LIST_COPY.cancel }));
    expect(detection.cancel).toHaveBeenCalled();
  });

  it('says while it reads, and where nothing was found', () => {
    const reading = render(
      <PdfFieldsPanel
        read={{ fields: PAGES, failed: false }}
        filled={new Map()}
        onGo={vi.fn()}
        detection={detecting({ open: true, reading: true })}
      />,
    );
    expect(reading.getByRole('status').textContent).toBe(DETECT_LIST_COPY.reading);
    reading.unmount();
    const none = render(
      <PdfFieldsPanel
        read={{ fields: PAGES, failed: false }}
        filled={new Map()}
        onGo={vi.fn()}
        detection={detecting({ open: true })}
      />,
    );
    expect(none.getByText(DETECT_LIST_COPY.none)).toBeTruthy();
  });
});
