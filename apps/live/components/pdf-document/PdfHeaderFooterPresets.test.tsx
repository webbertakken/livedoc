// @vitest-environment jsdom
// docs/specs/035-pdf-documents/document-tools.md "Presets": the Preset menu reads the person's presets, "None" first;
// choosing one puts its settings in the fields; Save as preset… asks a name in place, dimmed while every box is
// empty, a name empty or taken said; Delete preset asks first; a read that fails says so with Try again.
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HeaderFooterPresets, type HeaderFooterPresetRecord } from '@livedoc/pdf-documents';
import {
  apiCreateHeaderFooterPreset,
  apiDeleteHeaderFooterPreset,
  apiListHeaderFooterPresets,
} from '@/lib/api/header-footer-presets';
import { debugLog } from '@/lib/debug-log';
import {
  HEADER_PRESETS_COPY,
  forgetHeaderFooterPresets,
} from '@/lib/pdf-document/header-footer-presets';
import { PdfHeaderFooterForm } from '@/lib/pdf-document/pdf-header-footer';
import { track } from '@/lib/telemetry';
import { PdfHeaderFooterPresets } from './PdfHeaderFooterPresets';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
vi.mock('@/lib/api/header-footer-presets', () => ({
  apiListHeaderFooterPresets: vi.fn(),
  apiCreateHeaderFooterPreset: vi.fn(),
  apiDeleteHeaderFooterPreset: vi.fn(),
}));

const EMPTY = PdfHeaderFooterForm.of(null, 'Arimo');
const WORDED = { ...EMPTY, boxes: { ...EMPTY.boxes, footerCentre: 'Page <<page>>' } };

const FOOTER: HeaderFooterPresetRecord = {
  id: 'preset-0b7c3c2e-5a8f-4f21-9a43-1f2d3e4c5b6a',
  name: 'Report footer',
  settings: {
    boxes: { footerRight: '<<page>> of <<pages>>' },
    font: 'Arimo',
    size: 12,
    colour: '#112233',
    margins: [36, 36, 72, 72],
    pages: {},
    dateFormat: 'yyyy-mm-dd',
  },
  createdAt: 1,
};

function shown(form = WORDED) {
  const onApply = vi.fn();
  render(
    <PdfHeaderFooterPresets ownerId="ada" form={form} pages={3} font="Arimo" onApply={onApply} />,
  );
  return { onApply };
}

const menu = () => screen.getByRole('combobox', { name: HEADER_PRESETS_COPY.preset });
const saveAs = () => screen.getByRole('button', { name: HEADER_PRESETS_COPY.saveAs });

beforeEach(() => {
  vi.clearAllMocks();
  forgetHeaderFooterPresets();
  vi.mocked(apiListHeaderFooterPresets).mockResolvedValue([FOOTER]);
});

describe('PdfHeaderFooterPresets', () => {
  it('reads the presets, None first, and puts a chosen one’s settings in the fields', async () => {
    const { onApply } = shown();
    await waitFor(() => expect((menu() as HTMLButtonElement).disabled).toBe(false));
    expect([...menu().querySelectorAll('option')].map((option) => option.textContent)).toEqual([
      'None',
      'Report footer',
    ]);
    fireEvent.change(menu(), { target: { value: FOOTER.id } });
    expect(onApply).toHaveBeenCalledWith(PdfHeaderFooterForm.of(FOOTER.settings, 'Arimo'));
    expect(track).toHaveBeenCalledWith('Pdf', 'Selected', 'HeaderFooter.Preset');
    expect(debugLog).toHaveBeenCalledWith('[pdf] header-presets-read presets=1');
  });

  it('dims Save as preset… while every box is empty', async () => {
    shown(EMPTY);
    await waitFor(() => expect((menu() as HTMLButtonElement).disabled).toBe(false));
    expect((saveAs() as HTMLButtonElement).disabled).toBe(true);
  });

  it('keeps the fields as a preset under the name given, and says so', async () => {
    vi.mocked(apiCreateHeaderFooterPreset).mockImplementation(async (_owner, input) => ({
      ...input,
      createdAt: 2,
    }));
    shown();
    await waitFor(() => expect((saveAs() as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(saveAs());
    const name = screen.getByRole('textbox', { name: HEADER_PRESETS_COPY.name });
    fireEvent.change(name, { target: { value: ' Page footer ' } });
    fireEvent.keyDown(name, { key: 'Enter' });
    await waitFor(() => expect(apiCreateHeaderFooterPreset).toHaveBeenCalled());
    const [, input] = vi.mocked(apiCreateHeaderFooterPreset).mock.calls[0]!;
    expect(input.name).toBe('Page footer');
    expect(HeaderFooterPresets.isId(input.id)).toBe(true);
    expect(input.settings.boxes).toEqual({ footerCentre: 'Page <<page>>' });
    expect(input.settings).not.toHaveProperty('date');
    await waitFor(() =>
      expect(document.querySelector('[data-pdf-header-presets-said]')).toHaveProperty(
        'textContent',
        'Preset Page footer saved.',
      ),
    );
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'HeaderFooter.PresetSaved');
    expect(screen.queryByRole('textbox', { name: HEADER_PRESETS_COPY.name })).toBeNull();
    expect([...menu().querySelectorAll('option')]).toHaveLength(3);
  });

  it('says a name empty or taken, keeping nothing, and Escape puts the form away', async () => {
    shown();
    await waitFor(() => expect((saveAs() as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(saveAs());
    const name = screen.getByRole('textbox', { name: HEADER_PRESETS_COPY.name });
    fireEvent.keyDown(name, { key: 'Enter' });
    expect(await screen.findByRole('alert')).toHaveProperty(
      'textContent',
      HEADER_PRESETS_COPY.noName,
    );
    fireEvent.change(name, { target: { value: 'report FOOTER' } });
    fireEvent.keyDown(name, { key: 'Enter' });
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveProperty('textContent', HEADER_PRESETS_COPY.taken),
    );
    expect(apiCreateHeaderFooterPreset).not.toHaveBeenCalled();
    fireEvent.keyDown(name, { key: 'Escape' });
    expect(screen.queryByRole('textbox', { name: HEADER_PRESETS_COPY.name })).toBeNull();
  });

  it('asks before deleting the preset chosen, then deletes it', async () => {
    vi.mocked(apiDeleteHeaderFooterPreset).mockResolvedValue();
    shown();
    await waitFor(() => expect((menu() as HTMLButtonElement).disabled).toBe(false));
    fireEvent.change(menu(), { target: { value: FOOTER.id } });
    fireEvent.click(screen.getByRole('button', { name: HEADER_PRESETS_COPY.delete }));
    expect(screen.getByRole('group', { name: 'Delete the preset Report footer?' })).toBeDefined();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Delete' })));
    expect(apiDeleteHeaderFooterPreset).toHaveBeenCalledWith('ada', FOOTER.id);
    expect([...menu().querySelectorAll('option')]).toHaveLength(1);
    expect(screen.queryByRole('button', { name: HEADER_PRESETS_COPY.delete })).toBeNull();
  });

  it('says a change that fails, and reads the presets again', async () => {
    vi.mocked(apiDeleteHeaderFooterPreset).mockRejectedValue(new Error('offline'));
    shown();
    await waitFor(() => expect((menu() as HTMLButtonElement).disabled).toBe(false));
    fireEvent.change(menu(), { target: { value: FOOTER.id } });
    fireEvent.click(screen.getByRole('button', { name: HEADER_PRESETS_COPY.delete }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(await screen.findByRole('alert')).toHaveProperty(
      'textContent',
      HEADER_PRESETS_COPY.failed,
    );
    expect(debugLog).toHaveBeenCalledWith(
      '[pdf] header-presets-failed reason=deleted',
      'Error: offline',
    );
    await waitFor(() => expect(apiListHeaderFooterPresets).toHaveBeenCalledTimes(2));
  });

  it('says a read that fails, with Try again', async () => {
    vi.mocked(apiListHeaderFooterPresets).mockRejectedValueOnce(new Error('offline'));
    shown();
    const again = await screen.findByRole('button', { name: HEADER_PRESETS_COPY.tryAgain });
    expect(screen.getByText(HEADER_PRESETS_COPY.readFailed)).toBeDefined();
    fireEvent.click(again);
    await waitFor(() => expect((menu() as HTMLButtonElement).disabled).toBe(false));
  });
});
