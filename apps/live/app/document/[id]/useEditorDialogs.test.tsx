// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { Suspense, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EditorSeedIdContext } from './editor-seed-context';
import { useEditorDialogs } from './useEditorDialogs';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

// docs/specs/007-editor/user-preferences.md, the Settings deep link.

const LINK = '?settings=account&section=cloud-sync';

async function dialogsAt(address: string, seedId: string | null) {
  window.history.replaceState(null, '', address);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Suspense>
      <EditorSeedIdContext value={seedId}>{children}</EditorSeedIdContext>
    </Suspense>
  );
  const { result } = renderHook(() => useEditorDialogs(), { wrapper });
  await act(async () => {});
  return result.current;
}

afterEach(() => window.history.replaceState(null, '', '/'));

describe('the Settings deep link', () => {
  it('opens Settings in the document whose address names it', async () => {
    const dialogs = await dialogsAt(`/document/d${LINK}`, null);
    expect(dialogs.settingsOpen).toBe(true);
    expect(dialogs.settingsCategory).toBe('account');
    expect(dialogs.settingsSection).toBe('cloud-sync');
  });

  it('leaves the Explorer’s link to the Explorer, not to the editor it holds ready', async () => {
    const dialogs = await dialogsAt(`/explorer/recent${LINK}`, 'standby');
    expect(dialogs.settingsOpen).toBe(false);
    expect(dialogs.settingsCategory).toBe(null);
    expect(dialogs.settingsSection).toBe(null);
  });
});
