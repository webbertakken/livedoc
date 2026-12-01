// @vitest-environment jsdom
// docs/specs/029-sheets/files-and-print.md "Headers and Footers": Edit Custom Fields (D700).
import { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { resolvePrint, type ResolvedPrint } from '@livedoc/sheets';
import { PrintCustomFields } from './PrintCustomFields';

afterEach(cleanup);

function setup() {
  let latest: ResolvedPrint = resolvePrint({ head: { c: '{sheet}' } }, 'en-GB');
  function Host() {
    const [draft, setDraft] = useState(latest);
    return (
      <PrintCustomFields
        draft={draft}
        onDraft={(next) => {
          latest = next;
          setDraft(next);
        }}
      />
    );
  }
  render(<Host />);
  return { draft: () => latest };
}

const box = (name: string) => screen.getByRole<HTMLInputElement>('textbox', { name });

describe('Edit Custom Fields', () => {
  it('opens six boxes on the places’ words, each writing its place', () => {
    const { draft } = setup();
    const toggle = screen.getByRole('button', { name: 'Edit Custom Fields' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getAllByRole('textbox')).toHaveLength(6);
    expect(box('Header Centre').value).toBe('{sheet}');
    expect(box('Footer Left').maxLength).toBe(200);
    fireEvent.change(box('Footer Left'), { target: { value: 'Draft copy' } });
    expect(draft().foot).toEqual({ l: 'Draft copy' });
  });

  it('inserts a field where the last box’s caret was', () => {
    const { draft } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Edit Custom Fields' }));
    fireEvent.change(box('Footer Right'), { target: { value: 'Page  here' } });
    const right = box('Footer Right');
    right.setSelectionRange(5, 5);
    fireEvent.select(right);
    fireEvent.change(screen.getByRole('combobox', { name: 'Insert Field' }), {
      target: { value: 'page' },
    });
    expect(draft().foot.r).toBe('Page {page} here');
    // With no box focused yet, a field goes at the end of the first box.
    cleanup();
    const fresh = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Edit Custom Fields' }));
    fireEvent.change(screen.getByRole('combobox', { name: 'Insert Field' }), {
      target: { value: 'date' },
    });
    expect(fresh.draft().head.l).toBe('{date}');
  });
});
