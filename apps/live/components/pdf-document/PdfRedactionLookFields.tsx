'use client';

// A redaction mark's look when applied in its Properties (docs/specs/035-pdf-documents/redaction-and-protection.md "A
// redaction mark"): under When applied, Fill from the one colour picker with None first; Overlay text taken by Enter
// or leaving it, put back by Escape, or chosen as redaction codes ("Redaction codes"); and, while it has words, Font,
// Size, Text colour, Repeat to fill and Align.
import { useState } from 'react';
import {
  MARK_FONTS,
  OVERLAY_ALIGNS,
  PDF_OVERLAY_TEXT_MAX_CHARS,
  type OverlayAlign,
  type RedactionMark,
} from '@livedoc/pdf-documents';
import { OFFICE_PANEL_CONTROL } from '@/components/office/OfficePanel';
import {
  OFFICE_NO_COLOUR,
  OfficeDialogColourField,
} from '@/components/office/OfficeDialogColourField';
import { overlaySizeTyped, type RedactionLookAsked } from '@/lib/pdf-document/pdf-redaction-look';
import { track } from '@/lib/telemetry';
import { PdfRedactionCodesDialog } from './PdfRedactionCodesDialog';

/** The Font menu's first family: none chosen. */
const HELVETICA = 'Helvetica';

const ALIGN_NAMES: Readonly<Record<OverlayAlign, string>> = {
  left: 'Left',
  centre: 'Centre',
  right: 'Right',
};

function Row({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[7rem_1fr] items-center gap-2 px-2 py-1">
      <dt>
        <label htmlFor={id} className="text-supporting text-(--office-muted)">
          {label}
        </label>
      </dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}

/** A field whose typing is taken by Enter or leaving it, and put back by Escape. */
function TypedField({
  id,
  shown,
  onTake,
  className,
  maxLength,
  inputMode,
}: {
  id: string;
  shown: string;
  onTake: (typed: string) => void;
  className: string;
  maxLength?: number;
  inputMode?: 'numeric';
}) {
  const [typed, setTyped] = useState(shown);
  return (
    <input
      id={id}
      className={className}
      value={typed}
      maxLength={maxLength}
      inputMode={inputMode}
      onChange={(event) => setTyped(event.target.value)}
      onBlur={() => typed !== shown && onTake(typed)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          if (typed !== shown) onTake(typed);
        } else if (event.key === 'Escape' && typed !== shown) {
          event.preventDefault();
          event.stopPropagation();
          setTyped(shown);
        }
      }}
    />
  );
}

export function PdfRedactionLookFields({
  mark,
  ownerId,
  onLook,
}: {
  mark: RedactionMark;
  // Whose redaction codes are offered.
  ownerId: string;
  onLook: (asked: RedactionLookAsked) => void;
}) {
  const [coding, setCoding] = useState(false);
  const overlay = mark.overlay;
  const at = (part: string) => `redaction-${part}-${mark.id}`;
  const size = overlay ? String(overlay.size) : '';
  return (
    <section aria-labelledby={at('when')} data-pdf-redaction-look={mark.id} className="mt-2">
      <h3 id={at('when')} className="px-2 py-1 text-body text-(--office-ink)">
        When applied
      </h3>
      <dl>
        <Row id={at('fill')} label="Fill">
          <OfficeDialogColourField
            label="Fill"
            value={mark.fill ?? OFFICE_NO_COLOUR}
            leading="None"
            className={OFFICE_PANEL_CONTROL}
            onPick={(value) => onLook({ fill: value === OFFICE_NO_COLOUR ? null : value })}
          />
        </Row>
        <Row id={at('words')} label="Overlay text">
          {/* New words from anyone, or another mark, start the field afresh. */}
          <TypedField
            key={overlay?.words ?? ''}
            id={at('words')}
            shown={overlay?.words ?? ''}
            maxLength={PDF_OVERLAY_TEXT_MAX_CHARS}
            className={`${OFFICE_PANEL_CONTROL} w-full`}
            onTake={(words) => onLook({ overlay: { words } })}
          />
        </Row>
        <div className="px-2 py-1">
          <button
            type="button"
            className="h-field rounded-control border border-(--office-line) px-3 text-body text-(--office-ink) outline-none hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus)"
            onClick={() => {
              track('UI', 'Opened', 'PdfDocumentRedactionCodesDialog');
              setCoding(true);
            }}
          >
            Redaction codes…
          </button>
        </div>
        {overlay ? (
          <>
            <Row id={at('font')} label="Font">
              <select
                id={at('font')}
                className={`${OFFICE_PANEL_CONTROL} w-full`}
                value={overlay.font ?? HELVETICA}
                onChange={(event) =>
                  onLook({
                    overlay: { font: event.target.value === HELVETICA ? null : event.target.value },
                  })
                }
              >
                <option value={HELVETICA}>{HELVETICA}</option>
                {MARK_FONTS.map((family) => (
                  <option key={family} value={family}>
                    {family}
                  </option>
                ))}
              </select>
            </Row>
            <Row id={at('size')} label="Size">
              <span className="flex items-center gap-1">
                <TypedField
                  key={size}
                  id={at('size')}
                  shown={size}
                  inputMode="numeric"
                  className={`${OFFICE_PANEL_CONTROL} w-20`}
                  onTake={(typed) => {
                    const taken = overlaySizeTyped(typed);
                    if (taken !== null) onLook({ overlay: { size: taken } });
                  }}
                />
                <span className="text-body text-(--office-muted)">pt</span>
              </span>
            </Row>
            <Row id={at('colour')} label="Text colour">
              <OfficeDialogColourField
                label="Text colour"
                value={overlay.colour}
                className={OFFICE_PANEL_CONTROL}
                onPick={(colour) => onLook({ overlay: { colour } })}
              />
            </Row>
            <Row id={at('align')} label="Align">
              <select
                id={at('align')}
                className={`${OFFICE_PANEL_CONTROL} w-full`}
                value={overlay.align ?? 'centre'}
                onChange={(event) =>
                  onLook({ overlay: { align: event.target.value as OverlayAlign } })
                }
              >
                {OVERLAY_ALIGNS.map((align) => (
                  <option key={align} value={align}>
                    {ALIGN_NAMES[align]}
                  </option>
                ))}
              </select>
            </Row>
            <div className="px-2 py-1">
              <label className="flex min-h-row items-center gap-3 text-body pointer-coarse:min-h-11">
                <input
                  type="checkbox"
                  className="size-icon-row accent-(--office-primary)"
                  checked={overlay.repeat === true}
                  onChange={(event) => onLook({ overlay: { repeat: event.target.checked } })}
                />
                Repeat to fill
              </label>
            </div>
          </>
        ) : null}
      </dl>
      <PdfRedactionCodesDialog
        open={coding}
        ownerId={ownerId}
        onClose={() => setCoding(false)}
        onUse={(words) => {
          track('Pdf', 'Changed', 'RedactionMark.Codes');
          onLook({ overlay: { words } });
        }}
      />
    </section>
  );
}
