// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useRef, useState } from 'react';
import type { AccessLevel } from '@livedoc/api-schema';
import { WorkbookRecord } from '@livedoc/sheets';
import { apiListDocuments } from '@/lib/api/documents';
import {
  apiDownloadWorkbook,
  apiSaveWorkbookSettings,
  apiWorkbookConversion,
} from '@/lib/api/workbook';
import { downloadBlob } from '@/lib/download-blob';
import { openSpreadsheetFile } from '@/lib/spreadsheet/open-spreadsheet-file';
import { openPdfAsDocument } from '@/lib/pdf-document/open-pdf-as-document';
import type { SpreadsheetHistory } from '@/lib/spreadsheet/spreadsheet-menu-bindings';
import { track } from '@/lib/telemetry';
import { createOfficeBindingsChannel } from './office-bindings-channel';
import { SpreadsheetTitleRow, spreadsheetLevel } from './SpreadsheetTitleRow';
import { useSpreadsheetZoom } from './spreadsheet-zoom';
import { useShowFormulas } from '@/components/sheets/show-formulas';
import { useShowProtected } from '@/components/sheets/show-protected';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/download-blob', () => ({ downloadBlob: vi.fn() }));
vi.mock('@/lib/api/workbook', () => ({
  apiDownloadWorkbook: vi.fn(),
  apiWorkbookConversion: vi.fn(),
  apiConvertWorkbook: vi.fn(),
  apiSaveWorkbookSettings: vi.fn(),
}));
vi.mock('@/lib/api/documents', () => ({ apiListDocuments: vi.fn(async () => []) }));
// Where the host has email configured, as each test says (settings.md "Notification rules").
const capabilities = vi.hoisted(() => ({ emailEnabled: false }));
vi.mock('@/hooks/persistence/useCapabilities', () => ({
  useCapabilities: () => ({
    aiEnabled: false,
    emailEnabled: capabilities.emailEnabled,
    filesEnabled: false,
    imagesByUrl: false,
    abuseReports: false,
  }),
}));
vi.mock('@/lib/pdf-document/open-pdf-as-document', async (load) => ({
  ...(await load<object>()),
  openPdfAsDocument: vi.fn(async () => "This PDF couldn't be opened. Try again."),
}));
vi.mock('@/lib/spreadsheet/open-spreadsheet-file', async (load) => ({
  ...(await load<object>()),
  openSpreadsheetFile: vi.fn(),
}));

afterEach(() => {
  vi.clearAllMocks();
  capabilities.emailEnabled = false;
});

const SCOPE = { ownerId: 'o1', documentId: 'd1', shareCode: null };
const SETTINGS = WorkbookRecord.create({ locale: 'en-GB', timeZone: 'UTC' }).settings;
const fullScreen = vi.fn();

function Row({
  level = 'edit',
  history = null,
  channel = createOfficeBindingsChannel(),
  signedIn = false,
  local = false,
}: {
  signedIn?: boolean;
  local?: boolean;
  level?: AccessLevel;
  history?: SpreadsheetHistory | null;
  channel?: ReturnType<typeof createOfficeBindingsChannel>;
}) {
  const root = useRef<HTMLDivElement | null>(null);
  const [pushed] = useState(() => vi.fn());
  const { zoom } = useSpreadsheetZoom();
  const formulas = useShowFormulas();
  const protectedRanges = useShowProtected();
  return (
    <div ref={root}>
      <SpreadsheetTitleRow
        scope={SCOPE}
        tabId="t1"
        format="ods"
        settings={SETTINGS}
        documentName=""
        level={level}
        history={history}
        channel={channel}
        zoom={zoom}
        formulas={formulas}
        protectedRanges={protectedRanges}
        onFullScreen={fullScreen}
        keyScope={root}
        onWorkbook={undefined}
        pushUndo={pushed}
        local={local}
        signedIn={signedIn}
      />
    </div>
  );
}

const openMenu = (name: string) =>
  fireEvent.click(within(screen.getByRole('menubar')).getByRole('menuitem', { name }));
const item = (name: string | RegExp) => screen.getByRole('menuitem', { name });
const openSub = (name: string) => fireEvent.click(item(new RegExp(`^${name}`)));

describe('spreadsheetLevel', () => {
  it('reads a Viewer, a Participant and an Editor from the sheet’s two permissions', () => {
    expect(spreadsheetLevel(false, false)).toBe('view');
    expect(spreadsheetLevel(true, false)).toBe('participate');
    expect(spreadsheetLevel(true, true)).toBe('edit');
  });
});

// docs/specs/029-sheets/surface.md "Menu bar"; files-and-print.md "Download", "Converting".
describe('SpreadsheetTitleRow', () => {
  it('names an unnamed spreadsheet and sends the menus’ telemetry as a spreadsheet’s (D127)', () => {
    const channel = createOfficeBindingsChannel();
    render(<Row channel={channel} />);
    // Data holds only the sheet's items: one bound, so the menu shows.
    act(() =>
      channel.set({
        recentCodes: [],
        colours: null,
        actions: { 'create-filter-view': { run: vi.fn() } },
        fontSize: 10,
        setFontSize: () => {},
        fontFamily: null,
        setFontFamily: () => {},
        borders: null,
      }),
    );
    expect(screen.getByText('Untitled spreadsheet')).toBeTruthy();
    openMenu('Data');
    expect(track).toHaveBeenCalledWith('UI', 'Opened', 'SpreadsheetMenuData');
  });

  // grid-and-editing.md "Formulas" (D141): View › Show › Formulas is the person's view, ticked while on.
  it('ticks View › Show › Formulas once pressed', () => {
    render(<Row />);
    openMenu('View');
    openSub('Show');
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: /^Formulas/ }));
    openMenu('View');
    openSub('Show');
    expect(
      screen.getByRole('menuitemcheckbox', { name: /^Formulas/ }).getAttribute('aria-checked'),
    ).toBe('true');
  });

  // surface.md "Layout": View › Full Screen, open to a Viewer (D188).
  it('runs View › Full Screen, for a Viewer too', () => {
    render(<Row level="view" />);
    openMenu('View');
    fireEvent.click(item(/^Full Screen/));
    expect(fullScreen).toHaveBeenCalledOnce();
  });

  // contextual-help-links.md "Spreadsheets": Help › Help opens the spreadsheet's landing.
  it('opens the spreadsheet guides from Help › Help', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    render(<Row level="view" />);
    openMenu('Help');
    const menu = screen.getByRole('menu', { name: 'Help' });
    fireEvent.click(within(menu).getByRole('menuitem', { name: /^Help$/ }));
    expect(open).toHaveBeenCalledWith(
      expect.stringMatching(/\/help\/tabs\/spreadsheets\/$/),
      '_blank',
      'noopener',
    );
    open.mockRestore();
  });

  it('opens the function reference from Help › Function List', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    render(<Row level="view" />);
    openMenu('Help');
    fireEvent.click(item(/^Function List/));
    expect(open).toHaveBeenCalledWith(
      expect.stringMatching(/\/help\/tabs\/spreadsheets\/spreadsheet-functions\/$/),
      '_blank',
      'noopener',
    );
    open.mockRestore();
  });

  it('runs the open sheet’s items from the channel, ticked as it says', () => {
    const channel = createOfficeBindingsChannel();
    const bold = vi.fn();
    render(<Row channel={channel} />);
    act(() =>
      channel.set({
        recentCodes: [],
        colours: null,
        actions: { bold: { run: bold, checked: true } },
        fontSize: 10,
        setFontSize: () => {},
        fontFamily: null,
        setFontFamily: () => {},
        borders: null,
      }),
    );
    openMenu('Format');
    openSub('Text');
    const boldItem = screen.getByRole('menuitemcheckbox', { name: /Bold/ });
    expect(boldItem.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(boldItem);
    expect(bold).toHaveBeenCalled();
  });

  it('draws the toolbar from the open sheet: Bold pressed, the size field set through it', () => {
    const channel = createOfficeBindingsChannel();
    const bold = vi.fn();
    const setFontSize = vi.fn();
    const setFontFamily = vi.fn();
    render(<Row channel={channel} />);
    act(() =>
      channel.set({
        recentCodes: [],
        colours: null,
        actions: {
          bold: { run: bold, checked: true },
          'align-left': { run: vi.fn(), checked: true },
        },
        fontSize: 12,
        setFontSize,
        fontFamily: 'Arial',
        setFontFamily,
        borders: null,
      }),
    );
    const toolbar = screen.getByRole('toolbar');
    const boldButton = within(toolbar).getByRole('button', { name: /^Bold/ });
    expect(boldButton.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(boldButton);
    expect(bold).toHaveBeenCalled();
    const size = within(toolbar).getByRole<HTMLInputElement>('combobox', { name: /Font Size/i });
    expect(size.value).toBe('12');
    fireEvent.change(size, { target: { value: '14' } });
    fireEvent.keyDown(size, { key: 'Enter' });
    expect(setFontSize).toHaveBeenCalledWith(14);
    // formatting.md "Font": the active cell’s family, Arial for none, a family chosen set through the sheet.
    fireEvent.click(within(toolbar).getByRole('button', { name: 'Font: Arial' }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Lora' }));
    expect(setFontFamily).toHaveBeenCalledWith('Lora');
    expect(within(toolbar).getByRole('button', { name: /Horizontal Align: Left/ })).toBeTruthy();
  });

  // formatting.md "Borders": an Editor's toolbar opens the Borders panel, a placement drawn through the sheet.
  it('opens the Borders panel from the toolbar, a placement drawn through the open sheet', () => {
    const channel = createOfficeBindingsChannel();
    const apply = vi.fn();
    render(<Row channel={channel} />);
    act(() =>
      channel.set({
        recentCodes: [],
        colours: null,
        actions: {},
        fontSize: 10,
        setFontSize: () => {},
        fontFamily: 'Arial',
        setFontFamily: () => {},
        borders: { apply, colour: '#000000', setColour: vi.fn(), line: 'thin', setLine: vi.fn() },
      }),
    );
    fireEvent.click(within(screen.getByRole('toolbar')).getByRole('button', { name: 'Borders' }));
    fireEvent.click(
      within(screen.getByRole('dialog', { name: 'Borders' })).getByRole('button', {
        name: 'Outer Borders',
      }),
    );
    expect(apply).toHaveBeenCalledWith('outer');
    expect(screen.queryByRole('dialog', { name: 'Borders' })).toBeNull();
  });

  // surface.md "Grid": View › Zoom and the toolbar's field set the one zoom, for a Viewer too.
  it('zooms from View › Zoom and the toolbar’s field alike, the level ticked', () => {
    render(<Row level="view" />);
    const field = within(screen.getByRole('toolbar')).getByRole<HTMLInputElement>('combobox', {
      name: /Zoom/,
    });
    expect(field.value).toBe('100%');
    openMenu('View');
    openSub('Zoom');
    expect(screen.getByRole('menuitemradio', { name: '100%' }).getAttribute('aria-checked')).toBe(
      'true',
    );
    fireEvent.click(screen.getByRole('menuitemradio', { name: '150%' }));
    expect(field.value).toBe('150%');
    expect(track).toHaveBeenCalledWith('UI', 'Changed', 'SpreadsheetZoom');
    fireEvent.change(field, { target: { value: '110' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(field.value).toBe('110%');
    openMenu('View');
    openSub('Zoom');
    expect(screen.queryAllByRole('menuitemradio', { checked: true })).toEqual([]);
  });

  it('binds Undo and Redo to the person’s timeline for anyone who writes', () => {
    const history = { undo: vi.fn(), redo: vi.fn(), canUndo: true, canRedo: false };
    render(<Row level="participate" history={history} />);
    openMenu('Edit');
    fireEvent.click(item(/^Undo/));
    expect(history.undo).toHaveBeenCalled();
  });

  it('downloads its own standard and lists the losses of the other first', async () => {
    vi.mocked(apiDownloadWorkbook).mockResolvedValue({ blob: new Blob(['x']), fileName: 'a.ods' });
    vi.mocked(apiWorkbookConversion).mockResolvedValue({ from: 'ods', to: 'xlsx', losses: [] });
    render(<Row />);
    openMenu('File');
    openSub('Download');
    fireEvent.click(item('OpenDocument (.ods)'));
    await waitFor(() => expect(downloadBlob).toHaveBeenCalled());
    expect(track).toHaveBeenCalledWith('Spreadsheet', 'Exported', 'Ods');
    openMenu('File');
    openSub('Download');
    fireEvent.click(item(/Comma-separated/));
    await waitFor(() => expect(apiDownloadWorkbook).toHaveBeenCalledWith(SCOPE, 'csv', 't1'));
    openMenu('File');
    openSub('Download');
    fireEvent.click(item('Microsoft Excel (.xlsx)'));
    await waitFor(() => expect(apiWorkbookConversion).toHaveBeenCalled());
    expect(apiDownloadWorkbook).not.toHaveBeenCalledWith(SCOPE, 'xlsx', 't1');
  });

  it('says so when a download fails', async () => {
    vi.mocked(apiDownloadWorkbook).mockRejectedValue(new Error('offline'));
    render(<Row level="view" />);
    openMenu('File');
    openSub('Download');
    fireEvent.click(item('OpenDocument (.ods)'));
    expect(await screen.findByText('The file could not be downloaded. Try again.')).toBeTruthy();
  });

  it('offers Convert to an Editor alone', async () => {
    vi.mocked(apiWorkbookConversion).mockResolvedValue({ from: 'ods', to: 'xlsx', losses: [] });
    const { unmount } = render(<Row />);
    openMenu('File');
    fireEvent.click(item('Convert to Excel (.xlsx)'));
    await waitFor(() => expect(apiWorkbookConversion).toHaveBeenCalled());
    unmount();
    render(<Row level="participate" />);
    openMenu('File');
    expect(screen.queryByRole('menuitem', { name: 'Convert to Excel (.xlsx)' })).toBeNull();
  });

  // settings.md "Spreadsheet settings": File › Settings is an Editor's; Save Settings is one undo step.
  it('opens File › Settings for an Editor alone, and saves them as one undo step', async () => {
    const saved = { ...WorkbookRecord.create({ locale: 'en-GB', timeZone: 'UTC' }), rev: 1 };
    vi.mocked(apiSaveWorkbookSettings).mockResolvedValue({ workbook: saved, rev: 1 });
    vi.mocked(apiListDocuments).mockResolvedValue([]);
    const { unmount } = render(<Row />);
    openMenu('File');
    fireEvent.click(item('Settings'));
    const dialog = await screen.findByRole('dialog', { name: 'Settings for This Spreadsheet' });
    fireEvent.click(within(dialog).getByRole('tab', { name: 'Calculation' }));
    fireEvent.change(within(dialog).getByRole('combobox', { name: 'Recalculation' }), {
      target: { value: 'hour' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save Settings' }));
    await waitFor(() =>
      expect(apiSaveWorkbookSettings).toHaveBeenCalledWith(SCOPE, { ...SETTINGS, recalc: 'hour' }),
    );
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Settings for This Spreadsheet' })).toBeNull(),
    );
    expect(track).toHaveBeenCalledWith('Spreadsheet', 'Changed', 'Settings');
    unmount();
    render(<Row level="participate" />);
    openMenu('File');
    expect(screen.queryByRole('menuitem', { name: 'Settings' })).toBeNull();
  });

  it('opens a picked file as a new spreadsheet, or says why not', async () => {
    vi.mocked(openSpreadsheetFile).mockImplementation(async (_owner, _file, _where, progress) => {
      progress?.(0.5);
      return { ok: false, message: 'That file could not be read.' } as never;
    });
    const { container } = render(<Row />);
    const picker = container.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(['a,b'], 'Budget.csv', { type: 'text/csv' });
    fireEvent.change(picker, { target: { files: [file] } });
    expect(await screen.findByText('That file could not be read.')).toBeTruthy();
    vi.mocked(openSpreadsheetFile).mockResolvedValue({
      ok: true,
      documentId: 'd2',
      imported: 'csv',
    } as never);
    const assign = vi.fn();
    vi.spyOn(window, 'location', 'get').mockReturnValue({ assign } as never);
    fireEvent.change(picker, { target: { files: [file] } });
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/document/d2'));
    expect(track).toHaveBeenCalledWith('Spreadsheet', 'Imported', 'Csv');
  });

  // files-and-print.md "Opening": a .pdf opens as a PDF document beside this one, never as a spreadsheet.
  it('opens a picked PDF as a PDF document, and says why not', async () => {
    const { container } = render(<Row />);
    const picker = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(picker.accept).toContain('.pdf');
    const file = new File(['%PDF'], 'Scan.pdf', { type: 'application/pdf' });
    fireEvent.change(picker, { target: { files: [file] } });
    expect(await screen.findByText("This PDF couldn't be opened. Try again.")).toBeTruthy();
    expect(openPdfAsDocument).toHaveBeenCalledWith(
      file,
      { ownerId: 'o1', documentId: 'd1', thisBrowser: false },
      'open',
    );
    expect(openSpreadsheetFile).not.toHaveBeenCalled();
  });

  // docs/specs/029-sheets/settings.md "Notification rules" (The rules, D563) and "Tools" (D569).
  it('offers Notification Rules to a signed-in Editor where email is configured, and nowhere else', () => {
    const rulesShown = (props: Parameters<typeof Row>[0]) => {
      const { unmount } = render(<Row {...props} />);
      openMenu('Tools');
      const sub = screen.queryByRole('menuitem', { name: /^Notification Settings/ });
      if (sub) fireEvent.click(sub);
      const shown = {
        rules: screen.queryByRole('menuitem', { name: 'Notification Rules' }) !== null,
        comments: screen.queryByRole('menuitem', { name: 'Comment Notifications' }) !== null,
      };
      unmount();
      return shown;
    };
    expect(rulesShown({ signedIn: true })).toEqual({ rules: false, comments: false });
    capabilities.emailEnabled = true;
    expect(rulesShown({ signedIn: true })).toEqual({ rules: true, comments: true });
    expect(rulesShown({ signedIn: false })).toEqual({ rules: false, comments: false });
    expect(rulesShown({ signedIn: true, local: true })).toEqual({ rules: false, comments: true });
    expect(rulesShown({ signedIn: true, level: 'participate' })).toEqual({
      rules: false,
      comments: true,
    });
  });
});
