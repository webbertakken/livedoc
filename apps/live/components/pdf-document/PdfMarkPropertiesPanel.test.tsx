// @vitest-environment jsdom
// docs/specs/035-pdf-documents/marks.md "Changing a mark": Properties reads the one mark selected, its subject a field
// changed by Enter or leaving it and put back by Escape, and "Make this look the default"; with none it says so.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { BlobKey } from '@livedoc/document';
import { Mark, PageName, RedactionLook, type PdfThread } from '@livedoc/pdf-documents';
import { PINNED_FILE_COPY } from '@/lib/pdf-document/pdf-pinned-file';
import { EMBEDDED_COPY } from './PdfEmbeddedFilesPanel';
import type { PdfMarkProperties } from '@/lib/pdf-document/usePdfMarkProperties';
import { NO_MARK_COPY, PdfMarkPropertiesPanel } from './PdfMarkPropertiesPanel';

const ellipse = Mark.shape('ellipse', {
  id: 'e',
  page: PageName.ofObject(3),
  rect: [0, 0, 9, 9],
  width: 3,
  colour: '#123456',
  opacity: 1,
  author: 'Ada',
  createdAt: 1,
})!;

function panel(over: Partial<PdfMarkProperties> = {}, threads: readonly PdfThread[] = []) {
  const props: PdfMarkProperties = {
    open: true,
    close: vi.fn(),
    mark: ellipse,
    setSubject: vi.fn(),
    setGlyph: null,
    setRedactionLook: null,
    pageTurn: 0,
    setAngle: vi.fn(),
    makeDefault: vi.fn(),
    saveFile: null,
    actions: {},
    focusNonce: 0,
    ...over,
  };
  render(<PdfMarkPropertiesPanel properties={props} threads={threads} ownerId="ada" />);
  return props;
}

describe('the Properties panel', () => {
  // redaction-and-protection.md "A redaction mark": its look when applied, under When applied.
  it('shows a redaction’s look when applied', () => {
    const redaction = Mark.redaction({
      id: 'r',
      page: PageName.ofObject(3),
      quads: [Mark.quadOf([0, 0, 9, 9])],
      text: '',
      colour: '#c0392b',
      opacity: 1,
      ...RedactionLook.first(),
      author: 'Ada',
      createdAt: 1,
    })!;
    panel({ mark: redaction, setRedactionLook: vi.fn() });
    expect(screen.getByRole('heading', { name: 'When applied' })).toBeTruthy();
  });

  it('reads the mark, its subject its kind’s name until changed', () => {
    panel();
    expect(screen.getByText('Kind').nextSibling?.textContent).toBe('Ellipse');
    expect(screen.getByText('Line width').nextSibling?.textContent).toBe('3 pt');
    expect(screen.getByLabelText('Subject')).toHaveProperty('value', 'Ellipse');
    expect(screen.queryByRole('heading', { name: 'When applied' })).toBeNull();
  });

  it('changes the subject by Enter or leaving the field, and puts it back with Escape', () => {
    const props = panel();
    const field = screen.getByLabelText('Subject');
    fireEvent.change(field, { target: { value: 'Round this' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(props.setSubject).toHaveBeenLastCalledWith('Round this');
    fireEvent.change(field, { target: { value: 'Other' } });
    fireEvent.keyDown(field, { key: 'Escape' });
    expect(field).toHaveProperty('value', 'Ellipse');
    expect(props.close).not.toHaveBeenCalled();
    fireEvent.change(field, { target: { value: 'Left' } });
    fireEvent.blur(field);
    expect(props.setSubject).toHaveBeenLastCalledWith('Left');
    // Escape puts back what was typed; with nothing to put back it closes the panel.
    fireEvent.keyDown(field, { key: 'Escape' });
    expect(props.close).not.toHaveBeenCalled();
    fireEvent.keyDown(field, { key: 'Escape' });
    expect(props.close).toHaveBeenCalled();
  });

  // marks.md "Changing a mark": Rotate, Properties' Angle.
  it('turns a boxed mark by its Angle, snapped to 15°, and puts the field back with Escape', () => {
    const props = panel({ mark: { ...ellipse, turn: 37 } });
    const field = screen.getByLabelText('Angle');
    // A file's angle shows as the file has it.
    expect(field).toHaveProperty('value', '37');
    expect(field.getAttribute('inputmode')).toBe('numeric');
    fireEvent.change(field, { target: { value: '50' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(props.setAngle).toHaveBeenLastCalledWith(45);
    expect(field).toHaveProperty('value', '45');
    fireEvent.change(field, { target: { value: '100' } });
    fireEvent.keyDown(field, { key: 'Escape' });
    expect(field).toHaveProperty('value', '37');
    fireEvent.change(field, { target: { value: 'tilt' } });
    fireEvent.blur(field);
    expect(field).toHaveProperty('value', '37');
    expect(props.setAngle).toHaveBeenCalledTimes(1);
  });

  it('offers no Angle for a mark with no box to turn', () => {
    panel({ mark: Mark.line('line', { ...ellipse, id: 'l', line: [0, 0, 9, 9] })! });
    expect(screen.queryByLabelText('Angle')).toBeNull();
  });

  it('makes the look the default, and offers none where the kind takes none', () => {
    const props = panel();
    fireEvent.click(screen.getByRole('button', { name: 'Make this look the default' }));
    expect(props.makeDefault).toHaveBeenCalled();
  });

  // marks.md "Changing a mark": History, after Locked.
  it('lists the states its thread was given, and says where there are none', () => {
    panel({}, [
      {
        mark: 'e',
        resolved: false,
        comments: [],
        states: [{ id: 's1', state: 'Rejected', at: 2, by: { name: 'Bo', key: 'k' } }],
      },
    ]);
    const history = screen.getByText('History').nextSibling as HTMLElement;
    expect(
      within(history)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([expect.stringMatching(/^Rejected · Bo · /)]);
  });

  it('reads No states given. for a mark whose thread was given none', () => {
    panel();
    expect(screen.getByText('History').nextSibling?.textContent).toBe('No states given.');
  });

  it('says what to do with no mark, or several, selected', () => {
    panel({ mark: null, makeDefault: null });
    expect(screen.getByText(NO_MARK_COPY)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Make this look the default' })).toBeNull();
  });
});

// marks.md "Changing a mark": a Note's glyph is chosen in Properties, one of the standard's seven.
describe('a Note’s Properties', () => {
  it('offers its glyph, the one it shows chosen, and changes it', () => {
    const note = Mark.note({
      id: 'n',
      page: PageName.ofObject(3),
      rect: [0, 0, 20, 20],
      colour: '#fdf1a9',
      opacity: 1,
      author: 'Ada',
      createdAt: 1,
      glyph: 'help',
    })!;
    const setGlyph = vi.fn();
    panel({ mark: note, setGlyph });
    const glyph = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Glyph' });
    expect(glyph.value).toBe('help');
    expect([...glyph.options].map((option) => option.textContent)).toEqual([
      'Comment',
      'Note',
      'Help',
      'Key',
      'Insert',
      'Paragraph',
      'New paragraph',
    ]);
    fireEvent.change(glyph, { target: { value: 'key' } });
    expect(setGlyph).toHaveBeenCalledWith('key');
  });
});

// marks.md "Making a mark": a Pinned file's file, its size, Save file, and the warning a file that runs carries.
describe('the Properties panel on a Pinned file', () => {
  const pinned = (name: string) =>
    Mark.pinned({
      id: 'p',
      page: PageName.ofObject(3),
      rect: [0, 0, 20, 20],
      colour: '#fdf1a9',
      opacity: 1,
      author: 'Ada',
      createdAt: 1,
      file: { key: 'b'.repeat(64) as BlobKey, name, size: 2048, type: '' },
    })!;

  it('reads its file and size, and saves it', async () => {
    const saveFile = vi.fn(() => Promise.resolve(true));
    panel({ mark: pinned('terms.txt'), saveFile });
    expect(screen.getByText('terms.txt')).toBeTruthy();
    expect(screen.getByText('2 kB')).toBeTruthy();
    expect(screen.queryByText(EMBEDDED_COPY.runs)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Save terms.txt' }));
    await waitFor(() => expect(saveFile).toHaveBeenCalled());
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('warns of a file that runs on a computer, and says so where it could not be saved', async () => {
    panel({ mark: pinned('setup.exe'), saveFile: () => Promise.resolve(false) });
    expect(screen.getByText(EMBEDDED_COPY.runs)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save setup.exe' }));
    expect(await screen.findByRole('status')).toHaveProperty(
      'textContent',
      PINNED_FILE_COPY.not_saved,
    );
  });
});
