// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SheetAddOpts, SheetIds } from '../sheet-bar-actions';
import {
  CREATE_A_NEW_FORM,
  FORM_MADE,
  FORM_NOT_MADE,
  NEW_FORM_LOCAL_HINT,
  useCreateNewForm,
} from './useCreateNewForm';

// docs/specs/029-sheets/settings.md "Create a New Form" (D583 a tab reserved at the press, D584 nothing half-made,
// D585 dimmed in This Browser, D588 no undo step), "Telemetry".

const track = vi.fn<(...a: unknown[]) => void>();
vi.mock('@/lib/telemetry', () => ({ track: (...a: unknown[]) => track(...a) }));
const create = vi.fn<(owner: unknown, d: unknown) => Promise<void>>();
const bin = vi.fn<(owner: unknown, id: unknown) => Promise<void>>();
vi.mock('@/lib/api-client', () => ({
  apiCreateDocument: (owner: unknown, d: unknown) => create(owner, d),
  apiDeleteDocument: (owner: unknown, id: unknown) => bin(owner, id),
}));
const connect =
  vi.fn<
    (owner: unknown, id: unknown, form: unknown) => Promise<{ workbook: unknown; rev: number }>
  >();
vi.mock('@/lib/api/workbook-link', () => ({
  connectFormToSheet: (owner: unknown, id: unknown, form: unknown) => connect(owner, id, form),
}));
const toast = { error: vi.fn(), action: vi.fn() };
vi.mock('@/hooks/ui/useToast', () => ({ useToast: () => toast }));
const reserved = vi.fn<() => Window | null>();
vi.mock('@/lib/browser-tab', () => ({ openBlankTab: () => reserved() }));

type Placing = 'placed' | 'refused';
let placing: Placing;
const add = vi.fn((_place: string, opts?: SheetAddOpts): SheetIds => {
  queueMicrotask(() => (placing === 'placed' ? opts!.onPlaced!(opts!.ids!) : opts!.onRefused!()));
  return opts!.ids!;
});
const withdraw = vi.fn(async (_ids: SheetIds) => {});
const tab = { location: { href: '' }, close: vi.fn() };
const onWorkbook = vi.fn();
const WORKBOOK = { kind: 'workbook-record' };

const scope = { ownerId: 'me', documentId: 'book', shareCode: null };

function setup(over: { local?: boolean; bar?: null } = {}) {
  return renderHook(() =>
    useCreateNewForm({
      scope,
      local: over.local ?? false,
      bar: over.bar === null ? null : { add, withdraw },
      sheetNames: () => ['Sheet1', 'Form Responses 1'],
      copyFolderId: 'folder',
      onWorkbook,
    }),
  );
}

const press = async (result: ReturnType<typeof setup>['result']) => {
  await act(async () => {
    result.current[CREATE_A_NEW_FORM]!.run();
    await new Promise((r) => setTimeout(r, 0));
  });
};

beforeEach(() => {
  placing = 'placed';
  tab.location.href = '';
  reserved.mockReturnValue(tab as unknown as Window);
  create.mockResolvedValue(undefined);
  bin.mockResolvedValue(undefined);
  connect.mockResolvedValue({ workbook: WORKBOOK, rev: 2 });
});
afterEach(() => vi.clearAllMocks());

describe('Tools › Create a New Form', () => {
  it('is dimmed in This Browser and says why, and absent without the sheet bar', () => {
    const local = setup({ local: true }).result.current[CREATE_A_NEW_FORM]!;
    expect(local).toMatchObject({ disabled: true, hint: NEW_FORM_LOCAL_HINT });
    local.run();
    expect(create).not.toHaveBeenCalled();
    expect(setup({ bar: null }).result.current[CREATE_A_NEW_FORM]).toBeUndefined();
  });

  it('makes the form, then its sheet, then connects them, and opens the form in the reserved tab', async () => {
    const { result } = setup();
    await press(result);
    expect(reserved).toHaveBeenCalledOnce();
    const [, doc] = create.mock.calls[0]! as [
      string,
      { id: string; tabs: { id: string; form: unknown }[] },
    ];
    expect(create.mock.calls[0]![0]).toBe('me');
    expect(doc).toMatchObject({ name: 'Untitled Form', folderId: 'folder' });
    const opts = add.mock.calls[0]![1]!;
    expect(add.mock.calls[0]![0]).toBe('end');
    expect(opts).toMatchObject({ name: 'Form Responses 2', step: false });
    expect(doc.tabs[0]!.form).toMatchObject({
      sheet: { documentId: 'book', sheetId: opts.ids!.sheetId },
    });
    expect(connect).toHaveBeenCalledWith('me', 'book', {
      documentId: doc.id,
      tabId: doc.tabs[0]!.id,
      sheetId: opts.ids!.sheetId,
    });
    expect(create.mock.invocationCallOrder[0]!).toBeLessThan(add.mock.invocationCallOrder[0]!);
    expect(add.mock.invocationCallOrder[0]!).toBeLessThan(connect.mock.invocationCallOrder[0]!);
    expect(onWorkbook).toHaveBeenCalledWith(WORKBOOK);
    expect(track).toHaveBeenCalledWith('Spreadsheet', 'Created', 'Form');
    expect(tab.location.href).toBe(`${window.location.origin}/document/${doc.id}`);
  });

  it('leaves a toast with Open Form when the tab was blocked', async () => {
    reserved.mockReturnValue(null);
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const { result } = setup();
    await press(result);
    const { message, actions } = toast.action.mock.calls[0]![0] as {
      message: string;
      actions: { label: string; onSelect: () => void }[];
    };
    expect(message).toBe(FORM_MADE);
    expect(actions[0]!.label).toBe('Open Form');
    actions[0]!.onSelect();
    const id = (create.mock.calls[0]![1] as { id: string }).id;
    expect(open).toHaveBeenCalledWith(
      `${window.location.origin}/document/${id}`,
      '_blank',
      'noopener',
    );
  });

  it('makes nothing more when the document is refused', async () => {
    create.mockRejectedValue(new Error('nope'));
    const { result } = setup();
    await press(result);
    expect(add).not.toHaveBeenCalled();
    expect(tab.close).toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith(FORM_NOT_MADE);
    expect(track).not.toHaveBeenCalled();
  });

  it('bins the document when the sheet is refused', async () => {
    placing = 'refused';
    const { result } = setup();
    await press(result);
    const id = (create.mock.calls[0]![1] as { id: string }).id;
    expect(bin).toHaveBeenCalledWith('me', id);
    expect(connect).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith(FORM_NOT_MADE);
  });

  it('bins the document and withdraws the sheet when the connection is refused, saying a failed undo', async () => {
    connect.mockRejectedValue(new Error('denied'));
    bin.mockRejectedValue(new Error('down'));
    withdraw.mockRejectedValueOnce(new Error('down'));
    const { result } = setup();
    await press(result);
    expect(bin).toHaveBeenCalled();
    expect(withdraw).toHaveBeenCalledWith(add.mock.calls[0]![1]!.ids);
    expect(onWorkbook).not.toHaveBeenCalled();
    expect(tab.close).toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith(FORM_NOT_MADE);
  });

  it('does nothing on a second press while one is being made', async () => {
    let made!: () => void;
    create.mockReturnValueOnce(new Promise<void>((r) => (made = r)));
    const { result } = setup();
    act(() => result.current[CREATE_A_NEW_FORM]!.run());
    act(() => result.current[CREATE_A_NEW_FORM]!.run());
    await vi.waitFor(() => expect(create).toHaveBeenCalledOnce());
    await act(async () => {
      made();
      await new Promise((r) => setTimeout(r, 0));
    });
    await press(result);
    expect(create).toHaveBeenCalledTimes(2);
  });
});
