'use client';

// Link properties (docs/specs/035-pdf-documents/objects.md "Links": Link properties, Look, Locked): the side panel Link
// on the right, following the selected link. It reads where the link goes, then its Rectangle, Invisible or Visible;
// a visible one's Colour from the one colour picker, Line width and Line style; then Locked. Each choice applies at
// once, one step of undo. A locked link's look is dimmed; a link that goes to a file or an action is neither restyled
// nor locked.
import { useState } from 'react';
import {
  LINK_LINE_STYLES,
  LINK_LINE_WIDTHS,
  LinkLook,
  type LinkLineStyle,
  type LinkLineWidth,
} from '@livedoc/pdf-documents';
import { OFFICE_PANEL_CONTROL, OfficePanel } from '@/components/office/OfficePanel';
import { OfficeDialogColourField } from '@/components/office/OfficeDialogColourField';
import {
  PANEL_CHECK,
  PANEL_CHECK_ROW,
  PANEL_LABEL,
  PanelListField,
} from '@/components/text-document/TextDocumentPanelFields';
import {
  OFFICE_PANEL_WIDTH,
  clampPanelWidth,
  type OfficePanelSpec,
} from '@/lib/office/office-panels';
import { LINK_PROPERTIES } from '@/lib/pdf-document/pdf-menus';
import { NO_LINK_COPY, type PdfLinkProperties } from '@/lib/pdf-document/usePdfLinkProperties';

export const LINK_PROPERTIES_PANEL: OfficePanelSpec = {
  id: 'link-properties',
  title: 'Link',
  side: 'right',
  item: LINK_PROPERTIES,
};

type Rectangle = 'invisible' | 'visible';
const RECTANGLES: readonly (readonly [Rectangle, string])[] = [
  ['invisible', 'Invisible'],
  ['visible', 'Visible'],
];
const WIDTH_NAMES: Readonly<Record<LinkLineWidth, string>> = {
  thin: 'Thin',
  medium: 'Medium',
  thick: 'Thick',
};
const STYLE_NAMES: Readonly<Record<LinkLineStyle, string>> = {
  solid: 'Solid',
  dashed: 'Dashed',
  underline: 'Underline',
};
const WIDTHS = LINK_LINE_WIDTHS.map((width) => [width, WIDTH_NAMES[width]] as const);
const STYLES = LINK_LINE_STYLES.map((style) => [style, STYLE_NAMES[style]] as const);

export function PdfLinkPropertiesPanel({ properties }: { properties: PdfLinkProperties }) {
  const [width, setWidth] = useState<number>(OFFICE_PANEL_WIDTH.initial);
  const { link, setLook, setLocked } = properties;
  const look = link?.look ?? null;
  const dimmed = !link?.restylable;
  return (
    <OfficePanel
      spec={LINK_PROPERTIES_PANEL}
      width={width}
      onWidth={(next) => setWidth(clampPanelWidth(next))}
      onClose={properties.close}
      focusNonce={properties.focusNonce}
    >
      {link ? (
        <div data-pdf-link-properties="" className="flex flex-col gap-4 px-2 pt-1">
          <dl className="grid grid-cols-[7rem_1fr] gap-2">
            <dt className="text-supporting text-(--office-muted)">Goes to</dt>
            <dd className="text-body break-words text-(--office-ink)">{link.goesTo}</dd>
          </dl>
          <PanelListField
            label="Rectangle"
            value={look ? 'visible' : 'invisible'}
            options={RECTANGLES}
            disabled={dimmed}
            onChoose={(value) => setLook(value === 'visible' ? (look ?? LinkLook.VISIBLE) : null)}
          />
          {look ? (
            <>
              <div className="flex flex-col">
                <span className={PANEL_LABEL}>Colour</span>
                <OfficeDialogColourField
                  label="Link colour"
                  value={look.line}
                  className={OFFICE_PANEL_CONTROL}
                  disabled={dimmed}
                  onPick={(line) => setLook({ ...look, line: line.toLowerCase() })}
                />
              </div>
              <PanelListField
                label="Line width"
                value={look.lineWidth}
                options={WIDTHS}
                disabled={dimmed}
                onChoose={(lineWidth) => setLook({ ...look, lineWidth })}
              />
              <PanelListField
                label="Line style"
                value={look.lineStyle}
                options={STYLES}
                disabled={dimmed}
                onChoose={(lineStyle) => setLook({ ...look, lineStyle })}
              />
            </>
          ) : null}
          <label className={PANEL_CHECK_ROW}>
            <input
              type="checkbox"
              className={PANEL_CHECK}
              checked={link.locked}
              disabled={!link.lockable}
              onChange={(event) => setLocked(event.target.checked)}
            />
            Locked
          </label>
        </div>
      ) : (
        <p className="px-2 py-1 text-body text-(--office-muted)">{NO_LINK_COPY}</p>
      )}
    </OfficePanel>
  );
}
