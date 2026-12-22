// Feature art for the PDFs category, continued (pdf.tsx): the tools that work on the file as a whole. Words taken out
// of it, a scan read, two files compared, and its pages shown dark (docs/specs/035-pdf-documents/
// redaction-and-protection.md, scans.md, document-tools.md "Compare", dark-pages.md).

import { useId } from 'react';
import { at, INK, MUTED, Stage, SURFACE, Words } from './mode-parts';
import { Print, PrintLines, Sheet } from './pdf-parts';
import { SERIF } from './page-kit';

/** Redact for good: names and numbers marked, then applied, black where the words were. */
export function PdfRedactArt() {
  const lines = [
    { y: 34, before: 'The patient,', hidden: [55, 52], after: ', was seen on 4 May', afterX: 108 },
    { y: 46, before: 'and may be reached at', hidden: [80, 48], after: 'after', afterX: 131 },
  ] as const;
  return (
    <Stage canvas={false}>
      <Sheet x={14} y={8} w={166} h={110} />
      <Print x={28} y={23} size={8} weight={700}>
        Letter of referral
      </Print>
      {lines.map(({ y, before, hidden, after, afterX }, i) => (
        <g key={y}>
          <Print x={28} y={y} w={hidden[0] - 30}>
            {before}
          </Print>
          <Print x={afterX} y={y}>
            {after}
          </Print>
          <rect
            className="fill-black stroke-none dark:stroke-[#5a5a5a]"
            x={hidden[0]}
            y={y - 5.4}
            width={hidden[1]}
            height="7.2"
            strokeWidth="0.5"
          />
          <text
            className="fa-f-in"
            style={at(0.6 + i * 0.4)}
            x={hidden[0] + hidden[1] / 2}
            y={y - 0.2}
            textAnchor="middle"
            fontSize="4.6"
            fontWeight="600"
            fill="#fff"
          >
            Art. 10
          </text>
        </g>
      ))}
      <Print x={28} y={58}>
        six in the evening. She has agreed to this letter.
      </Print>
      {/* Marked and not applied yet: outlined, the words still there. */}
      <Print x={28} y={70} w={19}>
        Signed,
      </Print>
      <Print x={50} y={70} w={42}>
        Dr. A. Lindqvist
      </Print>
      <rect
        className="fa-f-ring stroke-[#dc2626] dark:stroke-[#f87171]"
        x="48.4"
        y="63.8"
        width="45"
        height="8.4"
        fill="none"
        strokeWidth="1"
        stroke="#dc2626"
      />
      <PrintLines x={28} y={78} w={138} widths={[1, 0.8]} />

      {/* The Redactions list: what is marked, and what applying does. */}
      <rect className={SURFACE} x="190" y="12" width="100" height="72" rx="4" strokeWidth="0.6" />
      <Words x={198} y={23} text="Redactions" size={5.8} weight={700} />
      {['A name, page 1', 'A number, page 1', 'A name, page 1'].map((text, i) => (
        <g key={i}>
          <rect
            className={
              i < 2
                ? 'fill-black stroke-none dark:stroke-[#5a5a5a]'
                : 'fill-none stroke-[#dc2626] dark:stroke-[#f87171]'
            }
            x="198"
            y={29.4 + i * 10}
            width="9"
            height="5.4"
            strokeWidth="0.8"
          />
          <Words x={211} y={34 + i * 10} text={text} size={4.8} />
        </g>
      ))}
      <rect
        className="fill-sky-700 dark:fill-sky-400"
        x="198"
        y="65"
        width="84"
        height="12"
        rx="6"
        fill="#0369a1"
      />
      <text
        className="fill-white dark:fill-sky-950"
        x="240"
        y="72.8"
        textAnchor="middle"
        fontSize="5.2"
        fontWeight="600"
        fill="#fff"
      >
        Apply redactions
      </text>
    </Stage>
  );
}

/** Read a scan: a page fed in askew, its words read, found and selected as text. */
export function PdfScanArt() {
  const scan = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  // A scan stays the picture it is: grey paper and uneven ink, whatever the scheme.
  const ink = 'fill-[#3f3a34] dark:fill-[#cfc9c0]';
  return (
    <Stage canvas={false}>
      <defs>
        <linearGradient id={`edge-${scan}`} x1="0" x2="1">
          <stop offset="0" stopColor="#000" stopOpacity="0.16" />
          <stop offset="0.07" stopColor="#000" stopOpacity="0" />
        </linearGradient>
      </defs>
      <Sheet x={36} y={6} w={228} h={112} />
      <g transform="rotate(-1.6 150 60)">
        <rect
          className="fill-[#efeae0] dark:fill-[#2b2926]"
          x="44"
          y="12"
          width="212"
          height="110"
          fill="#efeae0"
        />
        <rect x="44" y="12" width="212" height="110" fill={`url(#edge-${scan})`} />
        {/* What Find found, and the words a pointer dragged across. */}
        <rect
          className="fill-[#fcd34d] dark:fill-[#694300]"
          x="131"
          y="35.6"
          width="35"
          height="9"
          fill="#fcd34d"
        />
        <rect
          className="fa-f-grow-x fill-[#bfdbfe] dark:fill-[#344b68]"
          style={at(0.5)}
          x="59"
          y="47.6"
          width="132"
          height="9"
          fill="#bfdbfe"
        />
        <g className={ink} fontFamily={SERIF} fill="#3f3a34">
          <text x="60" y="29" fontSize="9" fontWeight="700">
            Receipt of deposit
          </text>
          <text x="60" y="43" fontSize="7" textLength="69" lengthAdjust="spacingAndGlyphs">
            We have received a
          </text>
          <text x="132" y="43" fontSize="7" textLength="33" lengthAdjust="spacingAndGlyphs">
            deposit
          </text>
          <text x="168" y="43" fontSize="7" textLength="58">
            of 2,480 from the
          </text>
          <text x="60" y="55" fontSize="7" textLength="130" lengthAdjust="spacingAndGlyphs">
            tenant of 12 Canal Street, second floor,
          </text>
          <text x="60" y="67" fontSize="7" textLength="126">
            to be paid back when the tenancy ends.
          </text>
        </g>
        <g transform="rotate(-9 214 84)">
          <circle
            className="stroke-[#8c5a3c] dark:stroke-[#c08a68]"
            cx="214"
            cy="86"
            r="13"
            fill="none"
            strokeWidth="1.2"
            stroke="#8c5a3c"
          />
          <text
            className="fill-[#8c5a3c] dark:fill-[#c08a68]"
            x="214"
            y="88.4"
            textAnchor="middle"
            fontSize="6.4"
            fontWeight="700"
            fill="#8c5a3c"
          >
            PAID
          </text>
        </g>
      </g>

      {/* Find, over the page's corner. */}
      <g>
        <rect className={SURFACE} x="196" y="8" width="92" height="15" rx="4" strokeWidth="0.6" />
        <Words x={203} y={17.4} text="deposit" size={5.4} />
        <rect
          className="fa-f-caret fill-slate-800 dark:fill-slate-100"
          x="221.4"
          y="12.4"
          width="0.7"
          height="6.4"
          fill="#1e293b"
        />
        <Words x={247} y={17.4} text="1 of 2" size={4.8} className={MUTED} />
        <path
          className="stroke-slate-500 dark:stroke-slate-300"
          d="M268 16.8l2.4-2.6 2.4 2.6M277 14.4l2.4 2.6 2.4-2.6"
          fill="none"
          strokeWidth="0.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          stroke="#64748b"
        />
      </g>
    </Stage>
  );
}

// Compare's own tints: struck through where a word went, underlined where one came (compare-texts.ts).
const WENT = 'fill-[#c5221f] dark:fill-[#f28b82]';
const CAME = 'fill-[#137333] dark:fill-[#81c995]';

/** Compare two PDFs: the pages side by side, what went on the left and what came on the right, one stepped to. */
export function PdfCompareArt() {
  const sides = [
    { x: 8, name: 'Agreement, March', rent: '1,180', days: 'thirty', came: false },
    { x: 153, name: 'This PDF now', rent: '1,240', days: 'sixty', came: true },
  ] as const;
  return (
    <Stage canvas={false}>
      {sides.map(({ x, name, rent, days, came }) => {
        const tint = came ? CAME : WENT;
        const daysW = came ? 18 : 20;
        return (
          <g key={name}>
            <Words x={x + 1} y={11} text={name} size={5} weight={600} />
            <Sheet x={x} y={16} w={139} h={100} />
            <Print x={x + 12} y={30} size={7.6} weight={700}>
              2. Rent and notice
            </Print>
            <Print x={x + 12} y={42} size={6} w={38}>
              The rent is
            </Print>
            <g className={tint}>
              <rect x={x + 51} y={36} width="17" height="8" opacity="0.22" />
              <rect x={x + 51} y={came ? 43.6 : 39.6} width="17" height="0.7" />
            </g>
            <Print x={x + 52} y={42} size={6} w={15}>
              {rent}
            </Print>
            <Print x={x + 70} y={42} size={6} w={48}>
              a month, paid on
            </Print>
            <Print x={x + 12} y={52} size={6} w={92}>
              the first. Either side may end it with
            </Print>
            <g className={tint}>
              <rect x={x + 11} y={56} width={daysW} height="8" opacity="0.22" />
              <rect x={x + 11} y={came ? 63.6 : 59.6} width={daysW} height="0.7" />
            </g>
            <Print x={x + 12} y={62} size={6} w={daysW - 2}>
              {days}
            </Print>
            <Print x={x + 14 + daysW} y={62} size={6}>
              days&apos; notice in writing.
            </Print>
            <rect
              className="fa-f-ring stroke-sky-600 dark:stroke-sky-400"
              x={x + 9.4}
              y="54.6"
              width={daysW + 3.2}
              height="10.8"
              rx="1"
              fill="none"
              strokeWidth="1"
              stroke="#0284c7"
            />
            <PrintLines x={x + 12} y={70} w={115} widths={[1, 0.9]} />
          </g>
        );
      })}

      {/* Which difference this is, and the steps to the ones beside it. */}
      <rect className={SURFACE} x="101" y="78" width="98" height="14" rx="7" strokeWidth="0.6" />
      <Words x={110} y={87} text="Previous" size={4.8} className={MUTED} />
      <text className={INK} x="150" y="87" textAnchor="middle" fontSize="4.8" fontWeight="600">
        2 of 2
      </text>
      <Words x={178} y={87} text="Next" size={4.8} className={MUTED} />
    </Stage>
  );
}

/** The same page in the light scheme or the dark one; its photograph is drawn once, the same in both. */
function SchemePage({ x, dark }: { x: number; dark: boolean }) {
  const paper = dark ? '#1f1f1f' : '#ffffff';
  const ink = dark ? '#e3e3e3' : '#1a1a1a';
  const bar = dark ? '#4a4a4a' : '#d4d4d4';
  return (
    <g>
      {/* The ground runs past the stage's side, where the card is a little wider than it. */}
      <rect
        x={dark ? x : x - 40}
        y="0"
        width="190"
        height="96"
        fill={dark ? '#020617' : '#f1f5f9'}
      />
      <rect
        x={x + 16}
        y="9"
        width="118"
        height="110"
        fill={paper}
        stroke={dark ? '#334155' : '#e2e8f0'}
        strokeWidth="0.6"
      />
      <text x={x + 27} y="23" fontFamily={SERIF} fontSize="8.4" fontWeight="700" fill={ink}>
        Harbours of the north
      </text>
      <svg x={x + 27} y="29" width="96" height="34" viewBox="0 0 96 34">
        <rect width="96" height="34" fill="#7dd3fc" />
        <circle cx="74" cy="10" r="5" fill="#fde68a" />
        <path d="M0 24l18-12 14 9 16-14 22 15 26-6v18H0z" fill="#0369a1" />
        <path d="M0 28q12-3 24 0t24 0 24 0 24 0v6H0z" fill="#0c4a6e" />
      </svg>
      <text x={x + 27} y="72" fontFamily={SERIF} fontSize="5.8" fill={ink}>
        The boats come in before the light does,
      </text>
      <g fill={bar}>
        {[1, 0.92, 1].map((w, i) => (
          <rect key={i} x={x + 27} y={77 + i * 5} width={96 * w} height="1.8" rx="0.9" />
        ))}
      </g>
    </g>
  );
}

/** Dark pages: one page as each scheme shows it, the words turned to light ink and the photograph left alone. */
export function PdfDarkPagesArt() {
  return (
    <Stage canvas={false}>
      <SchemePage x={0} dark={false} />
      <SchemePage x={150} dark />
      {/* The seam between them, and the scheme's own glyphs, sun and moon. */}
      <circle cx="150" cy="48" r="11" fill="#ffffff" stroke="#cbd5e1" strokeWidth="0.8" />
      <path d="M150 37a11 11 0 0 1 0 22z" fill="#1e293b" />
      <circle cx="145" cy="48" r="2.1" fill="none" stroke="#b45309" strokeWidth="1" />
      <path
        d="M145 43.4v1M145 51.6v1M140.4 48h1M148.6 48h1M141.8 44.8l.7.7M147.5 50.5l.7.7M141.8 51.2l.7-.7M147.5 45.5l.7-.7"
        stroke="#b45309"
        strokeWidth="0.9"
        strokeLinecap="round"
      />
      <path
        d="M157.4 49.8a3.4 3.4 0 1 1-4.1-4.5 2.7 2.7 0 0 0 4.1 4.5z"
        fill="none"
        stroke="#bae6fd"
        strokeWidth="0.9"
        strokeLinejoin="round"
      />
    </Stage>
  );
}
