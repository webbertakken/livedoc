// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FORM_LINK_COPIED,
  FORM_NOT_PUBLISHED,
  FORM_NOT_REACHED,
  FORM_ONLY_EDITORS,
  MANAGE_FORM,
  useManageForm,
} from './useManageForm';

// docs/specs/029-sheets/settings.md "Manage Form" (D821): Tools › Manage Form for the open sheet's form.

const track = vi.fn<(...a: unknown[]) => void>();
vi.mock('@/lib/telemetry', () => ({ track: (...a: unknown[]) => track(...a) }));
const formLink = vi.fn<(...a: unknown[]) => Promise<unknown>>();
vi.mock('@/lib/api/forms', () => ({ apiFormLink: (...a: unknown[]) => formLink(...a) }));
const toast = { error: vi.fn(), info: vi.fn() };
vi.mock('@/hooks/ui/useToast', () => ({ useToast: () => toast }));
const tab = { location: { href: '' }, close: vi.fn() };
const reserved = vi.fn<() => Window | null>();
vi.mock('@/lib/browser-tab', () => ({ openBlankTab: () => reserved() }));
const writeText = vi.fn<(text: string) => Promise<void>>();

const scope = { ownerId: 'me', documentId: 'book', shareCode: null };
const form = { documentId: 'formdoc', tabId: 'ftab', sheetId: 'sheet1' };
const unlink = vi.fn();

function setup(over: { form?: typeof form | null; unlink?: (() => void) | null } = {}) {
  return renderHook(() =>
    useManageForm({
      scope,
      form: over.form === undefined ? form : over.form,
      unlink: over.unlink === undefined ? unlink : over.unlink,
    }),
  );
}

const run = async (result: ReturnType<typeof setup>['result'], id: string) => {
  await act(async () => {
    result.current[id]!.run();
    await new Promise((r) => setTimeout(r, 0));
  });
};

const published = { link: { code: 'abc123', open: true, createdAt: 1 }, responses: 0 };

beforeEach(() => {
  tab.location.href = '';
  reserved.mockReturnValue(tab as unknown as Window);
  writeText.mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
});
afterEach(() => vi.clearAllMocks());

describe('Tools › Manage Form', () => {
  it('binds nothing while the open sheet takes no form’s responses, so every item is dimmed', () => {
    const { result } = setup({ form: null });
    expect(Object.keys(result.current)).toEqual([]);
  });

  it('opens the form’s document at its Form tab for Edit Form, counted', async () => {
    const { result } = setup();
    await run(result, MANAGE_FORM.edit);
    expect(tab.location.href).toBe('/document/formdoc#t=ftab');
    expect(track).toHaveBeenCalledWith('UI', 'Used', 'ManageFormEdit');
  });

  it('opens the form link for Go to Live Form', async () => {
    formLink.mockResolvedValue(published);
    const { result } = setup();
    await run(result, MANAGE_FORM.live);
    expect(formLink).toHaveBeenCalledWith('me', 'formdoc', 'ftab');
    expect(tab.location.href).toBe(`${window.location.origin}/form/abc123`);
    expect(track).toHaveBeenCalledWith('UI', 'Used', 'ManageFormLive');
  });

  it('copies the form link for Send Form, and says so', async () => {
    formLink.mockResolvedValue(published);
    const { result } = setup();
    await run(result, MANAGE_FORM.send);
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/form/abc123`);
    expect(toast.info).toHaveBeenCalledWith(FORM_LINK_COPIED);
    expect(reserved).not.toHaveBeenCalled();
  });

  it('says why when the form is unpublished, its link is not the reader’s, or it cannot be read', async () => {
    const { result } = setup();
    formLink.mockResolvedValue({ link: null, responses: 0 });
    await run(result, MANAGE_FORM.live);
    expect(tab.close).toHaveBeenCalled();
    expect(toast.error).toHaveBeenLastCalledWith(FORM_NOT_PUBLISHED);
    formLink.mockResolvedValue({ link: { code: '', open: true, createdAt: 1 }, responses: 0 });
    await run(result, MANAGE_FORM.send);
    expect(toast.error).toHaveBeenLastCalledWith(FORM_ONLY_EDITORS);
    formLink.mockRejectedValue(new Error('403'));
    await run(result, MANAGE_FORM.send);
    expect(toast.error).toHaveBeenLastCalledWith(FORM_NOT_REACHED);
    expect(writeText).not.toHaveBeenCalled();
  });

  it('unlinks as the tab menu does, an Editor’s alone', async () => {
    const { result } = setup();
    await run(result, MANAGE_FORM.unlink);
    expect(unlink).toHaveBeenCalled();
    expect(setup({ unlink: null }).result.current[MANAGE_FORM.unlink]).toBeUndefined();
  });

  it('says nothing more when the browser blocks the new tab', async () => {
    reserved.mockReturnValue(null);
    const { result } = setup();
    await run(result, MANAGE_FORM.live);
    expect(formLink).not.toHaveBeenCalled();
  });
});
