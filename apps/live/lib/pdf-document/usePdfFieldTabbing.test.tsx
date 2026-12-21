// @vitest-environment jsdom
// docs/specs/035-pdf-documents/fields.md "Filling": Tab and ⇧Tab move through the tab order across pages, scrolling to
// each; a radio group is one stop, its chosen button else its first; past either end the page's own keys go on; Next
// field goes on from the field that has the keys, else from the page in view, after the last to the first.
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FieldBehaviour, type PageField } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { FILL_IN_NEXT_FIELD } from './pdf-menus';
import { PDF_FIELD_REACH_MS, usePdfFieldTabbing } from './usePdfFieldTabbing';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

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

// Three pages: a name and a radio group (Small, Large chosen); none; an email.
const FIELDS = [
  [field('name'), field('size', { type: 'radio' }), field('size', { type: 'radio' })],
  [],
  [field('email')],
];

let root: HTMLElement;
const control = (page: number, at: number, name: string, radio?: { checked: boolean }) => {
  const input = document.createElement('input');
  if (radio) Object.assign(input, { type: 'radio', checked: radio.checked });
  Object.assign(input.dataset, {
    pdfField: name,
    pdfFieldPage: String(page),
    pdfFieldAt: String(at),
  });
  root.append(input);
  return input;
};

beforeEach(() => {
  root = document.createElement('div');
  document.body.append(root);
});
afterEach(() => {
  root.remove();
  vi.useRealTimers();
  vi.mocked(debugLog).mockClear();
});

const render = (over: { page?: number; filling?: boolean; fields?: typeof FIELDS | null } = {}) => {
  const goToPage = vi.fn();
  const view = renderHook(() =>
    usePdfFieldTabbing({
      fields: over.fields === undefined ? FIELDS : over.fields,
      pages: root,
      page: over.page ?? 0,
      goToPage,
      filling: over.filling ?? true,
    }),
  );
  return { ...view, goToPage };
};

describe('Tab in a field', () => {
  it('gives the keys to a radio group’s chosen button', () => {
    control(0, 0, 'name');
    control(0, 1, 'size', { checked: false });
    const large = control(0, 2, 'size', { checked: true });
    const { result } = render();
    expect(result.current.tab({ page: 0, at: 0, name: 'name' }, false)).toBe(true);
    expect(document.activeElement).toBe(large);
  });

  it('gives the keys to a radio group’s first button where none is chosen', () => {
    const small = control(0, 1, 'size', { checked: false });
    control(0, 2, 'size', { checked: false });
    const { result } = render();
    result.current.tab({ page: 0, at: 0, name: 'name' }, false);
    expect(document.activeElement).toBe(small);
  });

  it('goes back with ⇧Tab, and leaves the keys to the page past either end', () => {
    const name = control(0, 0, 'name');
    const { result } = render();
    expect(result.current.tab({ page: 0, at: 2, name: 'size' }, true)).toBe(true);
    expect(document.activeElement).toBe(name);
    expect(result.current.tab({ page: 0, at: 0, name: 'name' }, true)).toBe(false);
    expect(result.current.tab({ page: 2, at: 0, name: 'email' }, false)).toBe(false);
  });

  it('leaves the keys to the page while the fields are still read', () => {
    const { result } = render({ fields: null });
    expect(result.current.tab({ page: 0, at: 0, name: 'name' }, false)).toBe(false);
  });

  it('scrolls to a page not laid yet, and gives its field the keys once it is', () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'performance'] });
    const { result, goToPage } = render();
    expect(result.current.tab({ page: 0, at: 1, name: 'size' }, false)).toBe(true);
    expect(goToPage).toHaveBeenCalledWith(2);
    act(() => {
      vi.advanceTimersByTime(50);
    });
    const email = control(2, 0, 'email');
    act(() => {
      vi.advanceTimersByTime(50);
    });
    expect(document.activeElement).toBe(email);
  });

  it('gives up on a field not laid in time, and says so', () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'performance'] });
    const { result } = render();
    result.current.tab({ page: 0, at: 1, name: 'size' }, false);
    act(() => {
      vi.advanceTimersByTime(PDF_FIELD_REACH_MS + 100);
    });
    expect(debugLog).toHaveBeenCalledWith('[pdf] field-unreached page=3');
    control(2, 0, 'email');
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(document.activeElement).toBe(document.body);
  });
});

describe('Next field', () => {
  it('goes on from the field that has the keys', () => {
    control(0, 0, 'name').focus();
    const small = control(0, 1, 'size', { checked: false });
    const { result } = render();
    act(() => result.current.actions[FILL_IN_NEXT_FIELD]!.run());
    expect(document.activeElement).toBe(small);
  });

  it('starts from the page in view where no field has the keys', () => {
    const email = control(2, 0, 'email');
    const { result } = render({ page: 1 });
    act(() => result.current.actions[FILL_IN_NEXT_FIELD]!.run());
    expect(document.activeElement).toBe(email);
  });

  it('goes from the last field to the first', () => {
    control(2, 0, 'email').focus();
    const name = control(0, 0, 'name');
    const { result } = render();
    act(() => result.current.actions[FILL_IN_NEXT_FIELD]!.run());
    expect(document.activeElement).toBe(name);
  });

  it('is offered only while fields take values and the file has some', () => {
    expect(render({ filling: false }).result.current.actions).toEqual({});
    expect(render({ fields: [[], []] }).result.current.actions).toEqual({});
    expect(render({ fields: null }).result.current.actions).toEqual({});
  });
});
