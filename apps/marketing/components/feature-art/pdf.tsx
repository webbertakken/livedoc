// Feature art for the PDFs category (docs/specs/019-marketing/marketing-site.md "Story beats",
// docs/specs/035-pdf-documents/pdf-document.md): what a person does on a PDF's pages, each on one part of the surface
// drawn close enough to read. A clause marked and talked over, words changed in the file, a form filled in, a
// signature drawn and checked, and the pages put in order. pdf-more.tsx holds the tools that work on the whole file.
// Each is a finished picture at rest; the fa-f-* loops (app/feature-art/modes.css) move only its accents.

import type { ReactNode } from 'react';
import { at, Avatar, INK, MUTED, Stage, SURFACE, TEAMMATE, Words } from './mode-parts';
import {
  FIELD,
  HIGHLIGHT,
  IN_HAND,
  Print,
  PRINT_RULE,
  PRINT_SOFT,
  PrintLines,
  Sheet,
  signaturePath,
} from './pdf-parts';
import { EMERALD, SKY, VIOLET } from './shared';

// The red a drawing and a stamp are made in here, as a pen's: one that reads on paper and on dark paper.
const PEN = 'stroke-[#dc2626] dark:stroke-[#f87171]';
const PEN_TEXT = 'fill-[#dc2626] dark:fill-[#f87171]';

/** Highlight, draw and comment: a clause highlighted, a figure circled, a stamp, and the thread in the margin. */
export function PdfMarksArt() {
  return (
    <Stage canvas={false}>
      <Sheet x={14} y={8} w={166} h={110} />
      <Print x={28} y={23} size={8} weight={700}>
        2. Rent and notice
      </Print>
      <rect className={HIGHLIGHT} x="27" y="29.2" width="98" height="7.6" fill="#fde68a" />
      <Print x={28} y={35} w={96}>
        Thirty days&apos; notice, given in writing
      </Print>
      <Print x={28} y={44} w={74}>
        The rent is 1,240 a month,
      </Print>
      <path
        className={`fa-f-draw ${PEN}`}
        style={at(0.5)}
        pathLength="1"
        d="M71 38c-10-1.6-17 1.4-15.4 4.6s13 4 18.6 1.8 3.4-6.2-6.4-6.8"
        fill="none"
        strokeWidth="1"
        strokeLinecap="round"
        stroke="#dc2626"
      />
      <Print x={28} y={53} w={120}>
        paid on the first, and reviewed once a year.
      </Print>
      <PrintLines x={28} y={60} w={138} widths={[1, 0.94, 0.5]} />
      {/* The stamp, set a little askew as a person sets one. */}
      <g transform="rotate(-8 136 80)">
        <rect
          className={PEN}
          x="106"
          y="72"
          width="58"
          height="15"
          rx="2.5"
          fill="none"
          strokeWidth="1.3"
          stroke="#dc2626"
        />
        <text
          className={PEN_TEXT}
          x="135"
          y="82.6"
          textAnchor="middle"
          fontSize="8"
          fontWeight="800"
          letterSpacing="0.6"
          fill="#dc2626"
        >
          APPROVED
        </text>
      </g>

      {/* The thread on the clause: asked, answered. */}
      <rect className={SURFACE} x="190" y="18" width="100" height="58" rx="4" strokeWidth="0.6" />
      <Avatar x={201} y={29} initials="MC" colour={VIOLET} r={5} />
      <Words x={209} y={28} text="Maya Chen" size={4.8} weight={700} />
      <Words x={209} y={33.6} text="10:42" size={3.8} className={MUTED} />
      <Words x={196} y={43} text="Could we make this sixty days?" size={4.6} />
      <g className="fa-f-in" style={at(1.6)}>
        <path
          className="stroke-slate-200 dark:stroke-slate-700"
          d="M196 48.6h88"
          strokeWidth="0.5"
          stroke="#e2e8f0"
        />
        <Avatar x={201} y={57} initials="JR" colour={TEAMMATE} r={5} />
        <Words x={209} y={56} text="Jo Reyes" size={4.8} weight={700} />
        <Words x={209} y={61.6} text="10:44" size={3.8} className={MUTED} />
        <Words x={196} y={70.6} text="Yes, I will change it now." size={4.6} />
      </g>
    </Stage>
  );
}

/** Change the words on the page: a text box of the file's own in hand, a word retyped in it, a picture held. */
export function PdfEditTextArt() {
  return (
    <Stage canvas={false}>
      <Sheet x={24} y={7} w={252} h={110} />
      <Print x={42} y={24} size={10} weight={700}>
        Canal Street, second floor
      </Print>
      {/* The other boxes of the page, outlined faintly as Editing outlines each. */}
      <rect
        className="stroke-[#94a3b8] dark:stroke-[#627084]"
        x="39"
        y="14"
        width="134"
        height="14"
        fill="none"
        strokeWidth="0.5"
        strokeDasharray="1.6 1.4"
        stroke="#94a3b8"
      />
      <Print x={42} y={43} size={7.4} w={124}>
        A bright corner flat with two
      </Print>
      <Print x={42} y={53} size={7.4} w={45}>
        bedrooms, a
      </Print>
      <g className="fa-f-in" style={at(0.6)}>
        <Print x={90} y={53} size={7.4} w={52}>
          wide balcony
        </Print>
      </g>
      <rect
        className="fa-f-caret fill-[#2563eb] dark:fill-[#4283ff]"
        x="143.4"
        y="46.6"
        width="0.9"
        height="8"
        fill="#2563eb"
      />
      <Print x={42} y={63} size={7.4} w={118}>
        and a view over the water.
      </Print>
      <rect
        className={IN_HAND}
        x="39"
        y="35"
        width="134"
        height="32"
        fill="none"
        strokeWidth="0.8"
        stroke="#2563eb"
      />
      <PrintLines x={42} y={75} w={128} widths={[1, 0.94, 1]} />

      {/* A picture of the file's own, held by its handles and its turn. */}
      <g>
        <rect x="190" y="22" width="68" height="52" fill="#bae6fd" />
        <path d="M190 74V58l16-13 14 11 12-8 26 15v11z" fill="#0369a1" />
        <path d="M206 45l-16 13v16h22l8-18z" fill="#075985" />
        <circle cx="243" cy="34" r="5" fill="#fde68a" />
        <path className={IN_HAND} d="M224 22v-7" strokeWidth="0.7" stroke="#2563eb" />
        <rect
          className={IN_HAND}
          x="190"
          y="22"
          width="68"
          height="52"
          fill="none"
          strokeWidth="0.9"
          stroke="#2563eb"
        />
        <g className={`fill-white ${IN_HAND}`} strokeWidth="0.8" fill="#fff" stroke="#2563eb">
          {[190, 224, 258].flatMap((x) =>
            [22, 48, 74]
              .filter((y) => !(x === 224 && y === 48))
              .map((y) => (
                <rect key={`${x}-${y}`} x={x - 1.8} y={y - 1.8} width="3.6" height="3.6" />
              )),
          )}
          <circle cx="224" cy="14" r="2.2" />
        </g>
      </g>
    </Stage>
  );
}

/** A label of the form's own and its field, tinted, with what was typed. */
function FilledField({
  x,
  y,
  w,
  label,
  value,
  delay,
}: {
  x: number;
  y: number;
  w: number;
  label: string;
  value?: string;
  delay?: number;
}) {
  return (
    <g>
      <Print x={x} y={y} size={5} className={PRINT_SOFT}>
        {label}
      </Print>
      <rect
        className={FIELD}
        x={x}
        y={y + 2.6}
        width={w}
        height="10.5"
        strokeWidth="0.5"
        fill="#dbeafe"
        stroke="#2563eb"
      />
      {value ? (
        <g {...(delay === undefined ? {} : { className: 'fa-f-in', style: at(delay) })}>
          <Words x={x + 3.4} y={y + 10} text={value} size={5.8} />
        </g>
      ) : null}
    </g>
  );
}

/** A box of the form's own, ticked or not, with its words. */
function TickBox({
  x,
  y,
  label,
  ticked,
}: {
  x: number;
  y: number;
  label: string;
  ticked: boolean;
}) {
  return (
    <g>
      <rect
        className={FIELD}
        x={x}
        y={y}
        width="7"
        height="7"
        strokeWidth="0.5"
        fill="#dbeafe"
        stroke="#2563eb"
      />
      {ticked ? (
        <path
          className={PRINT_RULE}
          d={`M${x + 1.6} ${y + 3.7}l1.5 1.6 2.6-3.6`}
          fill="none"
          strokeWidth="1"
          strokeLinecap="round"
          strokeLinejoin="round"
          stroke="#1a1a1a"
        />
      ) : null}
      <Print x={x + 11} y={y + 5.6}>
        {label}
      </Print>
    </g>
  );
}

/** Fill in any form: the file's own fields, tinted, being typed into and ticked, the next one with the focus. */
export function PdfFillArt() {
  return (
    <Stage canvas={false}>
      <Sheet x={40} y={7} w={220} h={110} />
      <Print x={56} y={21} size={8.6} weight={700}>
        Library card application
      </Print>
      <FilledField x={56} y={31} w={112} label="Full name" value="Sam Okafor" delay={0.3} />
      <FilledField x={180} y={31} w={64} label="Date of birth" value="14 May 1991" delay={1} />
      <FilledField x={56} y={53} w={112} label="Street and number" value="12 Canal" />
      <rect
        className="fa-f-caret fill-slate-800 dark:fill-slate-100"
        x="83.6"
        y="57.4"
        width="0.7"
        height="7"
        fill="#1e293b"
      />
      <rect
        className={IN_HAND}
        x="55"
        y="54.6"
        width="114"
        height="12.5"
        rx="1.4"
        fill="none"
        strokeWidth="1.1"
        stroke="#2563eb"
      />
      <FilledField x={180} y={53} w={64} label="Postcode" />
      <TickBox x={56} y={75} label="I live in the city" ticked />
      <TickBox x={128} y={75} label="Send me the newsletter" ticked={false} />
    </Stage>
  );
}

/** Sign, and see who signed: a signature drawn on its line, and the panel's word on each signature in the file. */
export function PdfSignArt() {
  return (
    <Stage canvas={false}>
      <Sheet x={14} y={8} w={142} h={110} />
      <PrintLines x={28} y={18} w={114} widths={[1, 0.92, 1, 0.56]} />
      <path
        className={`fa-f-draw ${PRINT_RULE}`}
        style={at(0.3)}
        pathLength="1"
        d={signaturePath(52, 66)}
        fill="none"
        strokeWidth="1.2"
        strokeLinecap="round"
        stroke="#1a1a1a"
      />
      <path className={PRINT_RULE} d="M28 68h100" strokeWidth="0.6" stroke="#1a1a1a" />
      <Print x={28} y={75.6} size={5} className={PRINT_SOFT}>
        Tenant
      </Print>

      {/* The Signatures panel: each signature, whom its certificate names, when, and whether the file is as signed. */}
      <rect className={SURFACE} x="166" y="10" width="124" height="76" rx="4" strokeWidth="0.6" />
      <Words x={174} y={21} text="Signatures" size={5.8} weight={700} />
      {[
        ['Signed by Ana Ruiz', '21 Dec 2026, 16:08'],
        ['Signed by Sam Okafor', '22 Dec 2026, 10:42'],
      ].map(([who, when], i) => (
        <g key={who} transform={`translate(0 ${i * 29})`}>
          <g className={i === 1 ? 'fa-f-ring' : undefined}>
            <circle cx="179.5" cy="34" r="5" fill={EMERALD} fillOpacity="0.18" />
            <path
              className="stroke-emerald-700 dark:stroke-emerald-300"
              d="M177 34l1.8 1.8 3.4-3.6"
              fill="none"
              strokeWidth="1.1"
              strokeLinecap="round"
              strokeLinejoin="round"
              stroke="#047857"
            />
          </g>
          <Words x={189} y={33} text={who!} size={5} weight={600} />
          <Words x={189} y={39.4} text={when!} size={4.4} className={MUTED} />
          <Words x={189} y={45.8} text="Not changed since it was signed" size={4.4} />
        </g>
      ))}
    </Stage>
  );
}

/** One page of the organise view, its number under it. */
function OrganisePage({
  x,
  number,
  children,
}: {
  x: number;
  number: number;
  children?: ReactNode;
}) {
  return (
    <g transform={`translate(${x + 10} 18)`}>
      <Sheet x={0} y={0} w={38} h={50} />
      {children ?? (
        <PrintLines x={5} y={7} w={28} widths={[0.6, 1, 0.9, 1, 0.94, 1, 0.5]} gap={5} h={1.4} />
      )}
      <text className={MUTED} x="19" y="59" textAnchor="middle" fontSize="5" fill="#64748b">
        {number}
      </text>
    </g>
  );
}

/** Put the pages in order: the organise view, a page carried to its new place and the line that marks it. */
export function PdfOrganiseArt() {
  return (
    <Stage canvas={false}>
      <OrganisePage x={16} number={1}>
        <rect x="5" y="6" width="28" height="16" fill={SKY} opacity="0.55" />
        <PrintLines x={5} y={27} w={28} widths={[1, 0.8, 1, 0.5]} gap={5} h={1.4} />
      </OrganisePage>
      <OrganisePage x={66} number={2} />
      <OrganisePage x={176} number={4}>
        <path
          className="stroke-[#8a8a8a]"
          d="M6 40V10M6 40h26M10 34l6-8 6 4 9-14"
          fill="none"
          strokeWidth="1.2"
          stroke="#8a8a8a"
        />
      </OrganisePage>
      <OrganisePage x={226} number={5} />

      {/* Where the page will land, then the page itself, lifted. */}
      <g transform="translate(10 0)">
        <rect
          className="fill-sky-600 dark:fill-sky-400"
          x="119"
          y="16"
          width="1.6"
          height="54"
          rx="0.8"
          fill="#0284c7"
        />
        <g className="fa-f-carry" style={at(0.4, { '--fx': '52px', '--fy': '9px' })}>
          <g transform="rotate(4 144 42)">
            <rect x="127" y="20" width="38" height="50" fill="#0f172a" opacity="0.12" />
            <Sheet x={125} y={17} w={38} h={50} />
            <PrintLines x={130} y={24} w={28} widths={[0.6, 1, 0.9]} gap={5} h={1.4} />
            <path
              className={PRINT_RULE}
              d={signaturePath(139, 57)}
              fill="none"
              strokeWidth="0.8"
              strokeLinecap="round"
              stroke="#1a1a1a"
              transform="translate(56 24) scale(0.6)"
            />
            <rect
              className="stroke-sky-600 dark:stroke-sky-400"
              x="125"
              y="17"
              width="38"
              height="50"
              fill="none"
              strokeWidth="1.3"
              stroke="#0284c7"
            />
          </g>
          <g transform="translate(152 58)">
            <path
              className={INK}
              d="M0 0v10l2.8-2.6 1.8 4 1.6-.7-1.8-3.9 3.8-.2z"
              fill="#1e293b"
              stroke="#fff"
              strokeWidth="0.7"
            />
          </g>
        </g>
      </g>
    </Stage>
  );
}
