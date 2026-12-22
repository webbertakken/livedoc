// @vitest-environment jsdom
// docs/specs/035-pdf-documents/performance.md "The first pages": the title row while the code that works it loads: Back
// and the name with its format, over the menu bar's and the toolbar's empty places.
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { OfficeChrome } from './office-chrome';
import { OfficeOpeningTitleRow } from './OfficeOpeningTitleRow';

describe('a title row whose code is loading', () => {
  it('names the document and its format', () => {
    render(<OfficeOpeningTitleRow name="Lease" format="PDF" chrome={null} />);

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Lease');
    expect(screen.queryByText('PDF')).not.toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('goes back already', () => {
    const chrome = { back: { kind: 'explorer' } } as OfficeChrome;
    render(<OfficeOpeningTitleRow name="Lease" format="PDF" chrome={chrome} />);

    expect(screen.queryByRole('link')).not.toBeNull();
  });
});
