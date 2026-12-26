'use client';

// The Report a Bug entries (docs/specs/004-interface-design/report-a-bug-entries.md): one control per screen, each in
// its neighbours' style, all opening the one form. Every entry carries `data-bug-report-entry`, so a screenshot
// leaves it out, and names the dialog it opens.
import { BugIcon, Button, HoverCard, type ButtonSize } from '@livedoc/ui';
import { BAR_BUTTON } from '@/components/chrome/bar-button';
import { ChromeLabel, useChromeButtonClass } from '@/components/chrome/chrome-button';
import {
  HEADER_ACTION_BTN,
  HEADER_ACTION_TONE,
  HeaderGlyph,
} from '@/components/chrome/header-action';
import { OFFICE_ICON_BUTTON } from '@/components/office/office-icon-button';
import { BUG_REPORT_COPY as COPY } from './bug-report-copy';
import { useOpenBugReport } from './BugReportProvider';

// The bar the icon button stands in, drawn in the style of the controls beside it:
// - `chrome`: the chrome controls' button (ChromeControls, a toolbar group's flat button inside one);
// - `header`: the Explorer header's full-height action, the glyph over its name;
// - `office`: the office title row's round icon button;
// - `bar`: a drawn Explorer design's bar, an icon button like More beside it.
export type ReportBugLook = 'chrome' | 'header' | 'office' | 'bar';

// The header glyphs' size (SignInIcon's), and the office title row's (OfficeSettingsIcon's).
const HEADER_GLYPH_PX = 13;
const OFFICE_GLYPH_PX = 20;
const BAR_GLYPH_PX = 18;

export function ReportBugButton({
  labelled = false,
  look = 'chrome',
}: {
  labelled?: boolean;
  look?: ReportBugLook;
}) {
  const open = useOpenBugReport();
  const chromeClass = useChromeButtonClass(labelled);
  const className =
    look === 'header'
      ? `${HEADER_ACTION_BTN} ${HEADER_ACTION_TONE}`
      : look === 'office'
        ? OFFICE_ICON_BUTTON
        : look === 'bar'
          ? BAR_BUTTON
          : chromeClass;
  return (
    <HoverCard title={COPY.name} description={COPY.entryDescription}>
      <button
        type="button"
        data-bug-report-entry=""
        aria-haspopup="dialog"
        aria-label={COPY.name}
        onClick={(e) => open({ trigger: e.currentTarget })}
        className={className}
      >
        {look === 'header' ? (
          <>
            <HeaderGlyph>
              <BugIcon size={HEADER_GLYPH_PX} />
            </HeaderGlyph>
            <span>{COPY.name}</span>
          </>
        ) : look === 'office' ? (
          <BugIcon size={OFFICE_GLYPH_PX} />
        ) : look === 'bar' ? (
          <BugIcon size={BAR_GLYPH_PX} />
        ) : (
          <>
            <BugIcon />
            <ChromeLabel show={labelled}>{COPY.name}</ChromeLabel>
          </>
        )}
      </button>
    </HoverCard>
  );
}

// An error card's or crash panel's way to report, beside its retry action.
export function ReportBugScreenButton({
  size = 'sm',
  className,
}: {
  size?: ButtonSize;
  className?: string;
}) {
  const open = useOpenBugReport();
  return (
    <Button
      variant="secondary"
      size={size}
      data-bug-report-entry=""
      aria-haspopup="dialog"
      onClick={(e) => open({ trigger: e.currentTarget })}
      {...(className ? { className } : {})}
    >
      {COPY.name}
    </Button>
  );
}
