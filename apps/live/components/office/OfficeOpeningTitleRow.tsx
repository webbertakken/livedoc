'use client';

// The office shell's title row while the code that works it loads (docs/specs/035-pdf-documents/performance.md "The
// first pages"): Back and the name with its format, where the title row shows them, over the empty places of the menu
// bar and the toolbar, so nothing moves when they arrive.
import type { OfficeChrome } from './office-chrome';
import { OfficeMark } from './OfficeMark';
import {
  OFFICE_FORMAT_PILL,
  OFFICE_MENU_NAME,
  OFFICE_NAME_LINE,
  OFFICE_NAME_TEXT,
  OFFICE_TITLE_LINE,
  OFFICE_TOOLBAR_BAND,
  OFFICE_TOOLBAR_BAR,
} from './office-title-look';

export function OfficeOpeningTitleRow({
  name,
  format,
  chrome,
}: {
  name: string;
  format: string;
  chrome: OfficeChrome | null;
}) {
  return (
    <header className="bg-(--office-chrome) text-(--office-ink)">
      <div className={OFFICE_TITLE_LINE}>
        {chrome ? <OfficeMark back={chrome.back} /> : null}
        <div className="flex min-w-0 flex-1 flex-col">
          <div className={OFFICE_NAME_LINE}>
            <h1 className={`min-w-0 truncate px-2 ${OFFICE_NAME_TEXT}`}>{name}</h1>
            <span className={OFFICE_FORMAT_PILL}>{format}</span>
          </div>
          {/* A line of the menu bar's height. */}
          <div aria-hidden className="flex phone:hidden">
            <span className={OFFICE_MENU_NAME}>&nbsp;</span>
          </div>
        </div>
      </div>
      <div aria-hidden className={OFFICE_TOOLBAR_BAND}>
        <div className={OFFICE_TOOLBAR_BAR} />
      </div>
    </header>
  );
}
