// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PaneDocument } from '@/app/explorer/views';
import { AccessMark } from '@/app/explorer/designs/kit/Marks';
import { ViewInfo } from '@/app/explorer/ViewInfo';
import { SharedBadge } from '@/components/chrome/SharedBadge';
import { OfficeSaveStatusButton } from '@/components/office/OfficeSaveStatus';
import { ThisBrowserPill } from './ThisBrowserPill';

// docs/specs/006-document/offline-mode.md "What WebKit deletes": every place that says a document lives in This Browser
// says there what the browser does with it unvisited, and nowhere else.
const SAFARI =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15';
const CHROME_ON_IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/141.0 Mobile/15E148 Safari/604.1';
const CHROME =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36';

const userAgent = vi.spyOn(navigator, 'userAgent', 'get');
beforeEach(() => {
  userAgent.mockReturnValue(SAFARI);
});
afterEach(cleanup);

const description = (element: HTMLElement) =>
  document.getElementById(element.getAttribute('aria-describedby')!)!.textContent;

const SAID =
  /Safari also deletes it after seven days without a visit\. Sync Document keeps it on LiveDoc\./;

describe('a document in This Browser, in Safari', () => {
  it('says so on the pill', () => {
    render(<ThisBrowserPill />);
    expect(description(screen.getByRole('link'))).toMatch(SAID);
  });

  it('says so on the badge and in its legend, whose button names Sync Document', () => {
    const onManage = vi.fn();
    render(<SharedBadge shareable={false} offline onManage={onManage} />);
    const badge = screen.getByRole('button', { name: 'This Browser' });
    expect(description(badge)).toMatch(SAID);

    fireEvent.mouseEnter(badge);
    const legend = document.querySelector<HTMLElement>('[data-visibility-legend]')!;
    expect(within(legend).getByText(SAID)).toBeTruthy();
    fireEvent.click(within(legend).getByText('Sync Document'));
    expect(onManage).toHaveBeenCalled();
  });

  it('says so in the save status, beside Sync Document', () => {
    const onSync = vi.fn();
    render(<OfficeSaveStatusButton status="this-browser" onSync={onSync} />);
    fireEvent.click(screen.getByRole('button', { name: 'Saved in This Browser' }));
    expect(screen.getByText(SAID)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Sync Document' }));
    expect(onSync).toHaveBeenCalled();
    expect(screen.queryByText(SAID)).toBeNull();
  });

  it('says so in the Explorer', () => {
    const { container } = render(<ViewInfo selected={{ kind: 'offline' }} />);
    expect(container.textContent).toContain(
      'Safari also deletes them after seven days without a visit.',
    );
  });

  it('says nothing of the kind of a document on LiveDoc', () => {
    render(<OfficeSaveStatusButton status="saved" onSync={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'All changes saved' }));
    expect(screen.queryByText(/seven days/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Sync Document' })).toBeNull();
  });
});

describe('a document in This Browser, elsewhere', () => {
  it('names no Safari in another browser on an iPhone, which deletes it too', () => {
    userAgent.mockReturnValue(CHROME_ON_IPHONE);
    render(<ThisBrowserPill />);
    expect(description(screen.getByRole('link'))).toContain(
      'This browser also deletes it after seven days without a visit.',
    );
  });

  it('says nothing of it where the browser keeps it', () => {
    userAgent.mockReturnValue(CHROME);
    const local = { id: 'a', ownerId: 'offline' } as unknown as PaneDocument;
    const { container } = render(
      <>
        <ThisBrowserPill />
        <AccessMark document={local} />
        <ViewInfo selected={{ kind: 'offline' }} />
        <SharedBadge shareable={false} offline onManage={vi.fn()} />
        <OfficeSaveStatusButton status="this-browser" onSync={vi.fn()} />
      </>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Saved in This Browser' }));
    fireEvent.mouseEnter(screen.getByRole('button', { name: 'This Browser' }));
    expect(container.textContent).toContain("Clearing this browser's site data deletes it.");
    expect(container.textContent).not.toMatch(/seven days|Safari|Sync Document keeps/);
    expect(screen.queryByText('Sync Document')).toBeNull();
    expect(screen.getByText('Change Who Can See This')).toBeTruthy();
  });
});
