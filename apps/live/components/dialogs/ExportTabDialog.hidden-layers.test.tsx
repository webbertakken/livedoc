// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createShape, type Tab } from '@livedoc/document';
import { ExportTabDialog } from './ExportTabDialog';

// docs/specs/006-document/layers.md "Who takes a hidden layer": an Editor may take one, in the image formats by a
// switch and in JSON always; anybody else takes none, in no format.
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/icon-registry', async (orig) => ({
  ...(await orig<typeof import('@/lib/icon-registry')>()),
  ensureIconCatalogs: vi.fn(async () => {}),
}));

const SWITCH = "Include layers you've hidden in the Layers panel.";
const NOTE = /keeps the layers you've hidden/;
const box = (id: string, label: string, layerId: string) => ({
  ...createShape('square', 0, 0),
  id,
  label,
  layerId,
});
const tab = {
  id: 't1',
  name: 'Plan',
  elements: [box('e1', 'Our team', 'l1'), box('e2', 'For me alone', 'l2')],
  layers: [
    { id: 'l1', name: 'Base' },
    { id: 'l2', name: 'Mine', visible: false },
  ],
} as unknown as Tab;

function open(card: RegExp, props: { mayTakeHiddenLayers: boolean; tab?: Tab }) {
  render(<ExportTabDialog tab={tab} documentName="Doc" onClose={vi.fn()} {...props} />);
  fireEvent.click(screen.getByRole('button', { name: card }));
}
const text = () => (screen.getByRole('textbox') as HTMLTextAreaElement).value;

afterEach(cleanup);

describe('exporting a tab with a hidden layer', () => {
  it.each([/JSON/, /Excalidraw/, /Markdown/, /Mermaid/])(
    'leaves it out of %s for whoever may not edit',
    (card) => {
      open(card, { mayTakeHiddenLayers: false });
      expect(text()).toContain('Our team');
      expect(text()).not.toContain('For me alone');
      expect(screen.queryByText(NOTE)).toBeNull();
    },
  );

  it('keeps it in an Editor’s JSON, which imports back, and says so', () => {
    open(/JSON/, { mayTakeHiddenLayers: true });
    expect(text()).toContain('For me alone');
    expect(screen.getByText(NOTE)).toBeTruthy();
  });

  it('says nothing of it when no layer is hidden', () => {
    open(/JSON/, { mayTakeHiddenLayers: true, tab: { ...tab, layers: [tab.layers![0]!] } });
    expect(screen.queryByText(NOTE)).toBeNull();
  });

  it('offers the switch to an Editor alone', async () => {
    open(/SVG/, { mayTakeHiddenLayers: true });
    await waitFor(() => expect(screen.getByText(SWITCH)).toBeTruthy());
    cleanup();
    open(/SVG/, { mayTakeHiddenLayers: false });
    await waitFor(() => expect(screen.getByText(/pattern/i)).toBeTruthy());
    expect(screen.queryByText(SWITCH)).toBeNull();
  });
});
