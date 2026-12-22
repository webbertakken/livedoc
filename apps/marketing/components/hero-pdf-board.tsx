import type { ReactNode } from 'react';
import type { IconPrim } from '@livedoc/icons';
import {
  lucideBookmark,
  lucideChevronDown,
  lucideChevronLeft,
  lucideChevronRight,
  lucideGalleryVertical,
  lucideLayers,
  lucideMinus,
  lucidePaperclip,
  lucidePlus,
  lucideSignature,
  lucideTextCursorInput,
  lucideX,
} from '@livedoc/icons/lucide';
import { Prims } from '@livedoc/ui';
import { FONT, TEAMMATE, at } from '@/components/art-tokens';
import { SERIF } from '@/components/feature-art/page-kit';

// The PDF scene (docs/specs/019-marketing/marketing-site.md "Feature scenes"): a rental agreement as its editor shows
// it (docs/specs/035-pdf-documents/reading-surface.md), in the office shell (hero-pdf-window.tsx): the rail with
// Thumbnails open beside the pages, a thread in the margin and the page bar over the foot. The page arrives whole, as
// a PDF does. A clause is highlighted and questioned, a teammate changes the words on the page and answers, then you
// fill in the fields, tick the box and sign. Each piece plays at its own --d (hero-mode-animations.css; a teammate's
// hold and what their edit takes away in hero-scenes/pdf.css). White paper in light; in dark, the pages as Dark pages
// shows them (dark-pages.md).

// The script, in seconds.
const T = {
  page: 0.1,
  highlight: 1.0,
  thread: 1.7,
  hold: 3.0,
  edit: 3.7,
  reply: 4.9,
  name: 5.8,
  date: 6.5,
  tick: 7.2,
  sign: 7.9,
} as const;

// The rail, the Thumbnails panel, then the pages' ground with the comments' margin at its right.
const RAIL = 24;
const PANEL = { x: RAIL, w: 80 } as const;
const PAGE = { x: 122, y: 12, w: 300, h: 388 } as const;
const LEFT = PAGE.x + 34;
const RIGHT = PAGE.x + PAGE.w - 34;
const COLUMN = RIGHT - LEFT;
const MARGIN = { x: 434, w: 156 } as const;

// Maya, who asks; Jo, who changes the words.
const COMMENTER = '#8b5cf6';

// The page's paper and its ink, light, and as Dark pages mirrors them.
const PAPER = 'fill-white dark:fill-[#1f1f1f]';
const PRINT = 'fill-[#111111] dark:fill-[#e3e3e3]';
const PRINT_SOFT = 'fill-[#555555] dark:fill-[#b0b0b0]';
const RULE = 'stroke-[#111111] dark:stroke-[#e3e3e3]';
const HIGHLIGHT = 'fill-[#fde68a] dark:fill-[#694300]';
const FIELD = 'fill-[#dbeafe] stroke-[#2563eb] dark:fill-[#313d4d] dark:stroke-[#4283ff]';
// The shell around it, as office-shell.css has it.
const CHROME = 'fill-white dark:fill-slate-900';
const LINE = 'stroke-slate-200 dark:stroke-slate-700';
const INK = 'fill-slate-900 dark:fill-slate-100';
const MUTED = 'fill-slate-600 dark:fill-slate-300';
const ICON = 'text-slate-700 dark:text-slate-300';
const CARD =
  'fill-white stroke-slate-200 drop-shadow-[0_1px_2px_rgb(15_23_42/0.12)] dark:fill-slate-800 dark:stroke-slate-700';

// The rail's panels, in its own order.
const RAIL_PANELS = [
  lucideGalleryVertical,
  lucideBookmark,
  lucidePaperclip,
  lucideLayers,
  lucideSignature,
  lucideTextCursorInput,
];

/** A shell glyph of `size` with its middle at (x, y). */
function Glyph({
  icon,
  x,
  y,
  size,
  className = ICON,
}: {
  icon: readonly IconPrim[];
  x: number;
  y: number;
  size: number;
  className?: string;
}) {
  return (
    <g
      className={className}
      transform={`translate(${x - size / 2} ${y - size / 2}) scale(${size / 24})`}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <Prims prims={icon} />
    </g>
  );
}

/** A line of the agreement. `w` holds it to a width, where something is drawn against its words. */
function Printed({
  x = LEFT,
  y,
  children,
  size = 9,
  weight,
  w,
  className = PRINT,
}: {
  x?: number;
  y: number;
  children: string;
  size?: number;
  weight?: number;
  w?: number;
  className?: string;
}) {
  return (
    <text
      className={className}
      x={x}
      y={y}
      fontFamily={SERIF}
      fontSize={size}
      fontWeight={weight}
      textLength={w}
      lengthAdjust="spacingAndGlyphs"
    >
      {children}
    </text>
  );
}

/** A field's tint and edge, and what is typed into it. */
function Field({ x, y, w, text, d }: { x: number; y: number; w: number; text: string; d: number }) {
  return (
    <g>
      <rect className={FIELD} x={x} y={y} width={w} height="14" strokeWidth="0.5" />
      <text
        className={`hm-type ${PRINT}`}
        style={at(d, { '--steps': text.length })}
        x={x + 4}
        y={y + 10}
        fontFamily={FONT}
        fontSize="8.5"
      >
        {text}
      </text>
    </g>
  );
}

/** A page in the Thumbnails panel, its number under it; the page in view outlined. */
function Thumbnail({ y, number, children }: { y: number; number: number; children: ReactNode }) {
  const w = 48;
  const x = PANEL.x + (PANEL.w - w) / 2;
  const current = number === 1;
  return (
    <g>
      <rect
        className={`${PAPER} ${current ? 'stroke-sky-600 dark:stroke-sky-400' : LINE}`}
        x={x}
        y={y}
        width={w}
        height="62"
        strokeWidth={current ? 1.4 : 0.7}
      />
      <svg x={x} y={y} width={w} height="62" viewBox="0 0 300 388">
        {children}
      </svg>
      <text
        className={current ? INK : MUTED}
        x={x + w / 2}
        y={y + 72}
        textAnchor="middle"
        fontFamily={FONT}
        fontSize="7"
        fontWeight={current ? 600 : undefined}
      >
        {number}
      </text>
    </g>
  );
}

/** Lines of print too small to read, as a thumbnail shows them. */
function SmallPrint({ y, widths }: { y: number; widths: readonly number[] }) {
  return (
    <g className="fill-[#8a8a8a] dark:fill-[#8f8f8f]">
      {widths.map((w, i) => (
        <rect key={i} x="34" y={y + i * 13} width={COLUMN * w} height="5" />
      ))}
    </g>
  );
}

function LeftSide() {
  return (
    <g>
      <rect className={CHROME} x="0" y="0" width={RAIL + PANEL.w} height="375" />
      <path className={LINE} d={`M${RAIL} 0V375M${RAIL + PANEL.w} 0V375`} strokeWidth="0.8" />
      <rect className="fill-sky-100 dark:fill-sky-900" x="4" y="7" width="16" height="16" rx="3" />
      {RAIL_PANELS.map((icon, i) => (
        <Glyph
          key={i}
          icon={icon}
          x={RAIL / 2}
          y={15 + i * 20}
          size={10}
          className={i === 0 ? 'text-sky-800 dark:text-sky-100' : ICON}
        />
      ))}
      <text
        className={INK}
        x={PANEL.x + 8}
        y="17.5"
        fontFamily={FONT}
        fontSize="8"
        fontWeight="600"
      >
        Thumbnails
      </text>
      <Glyph icon={lucideX} x={PANEL.x + PANEL.w - 10} y={15} size={8} />
      <Thumbnail y={30} number={1}>
        <text className={PRINT} x="34" y="42" fontFamily={SERIF} fontSize="24" fontWeight="700">
          Rental agreement
        </text>
        <SmallPrint y={74} widths={[0.3, 1, 0.82]} />
        <SmallPrint y={122} widths={[0.3, 0.86, 0.9, 0.5]} />
        <SmallPrint y={182} widths={[0.3, 1]} />
        <g className="fill-[#dbeafe] dark:fill-[#313d4d]">
          <rect x="70" y="208" width="90" height="16" />
          <rect x="206" y="208" width="60" height="16" />
        </g>
        <path className={RULE} d="M34 298h96M170 298h96" strokeWidth="3" />
      </Thumbnail>
      <Thumbnail y={114} number={2}>
        <SmallPrint y={34} widths={[0.4, 1, 0.96, 1, 0.7]} />
        <SmallPrint y={116} widths={[0.36, 0.98, 1, 0.92, 1, 0.44]} />
        <SmallPrint y={212} widths={[0.42, 1, 0.94, 1, 0.98, 0.3]} />
      </Thumbnail>
      <Thumbnail y={198} number={3}>
        <SmallPrint y={34} widths={[0.34, 1, 0.9]} />
        <rect
          className="fill-none stroke-[#8a8a8a]"
          x="34"
          y="92"
          width={COLUMN}
          height="140"
          strokeWidth="4"
        />
        <path
          className="stroke-[#8a8a8a]"
          d="M34 160h120V92M154 160v72M200 232v-48h66"
          strokeWidth="4"
          fill="none"
        />
      </Thumbnail>
    </g>
  );
}

/** Someone in a card: their initials, their name and when. */
function Person({
  y,
  initials,
  name,
  when,
  colour,
}: {
  y: number;
  initials: string;
  name: string;
  when: string;
  colour: string;
}) {
  const x = MARGIN.x + 15;
  return (
    <g>
      <circle cx={x} cy={y} r="7" fill={colour} />
      <text x={x} y={y + 2.4} textAnchor="middle" fontSize="6.5" fontWeight="700" fill="#fff">
        {initials}
      </text>
      <text className={INK} x={x + 12} y={y + 0.4} fontSize="8" fontWeight="700">
        {name}
      </text>
      <text className={MUTED} x={x + 12} y={y + 8} fontSize="6.4">
        {when}
      </text>
    </g>
  );
}

/** The thread on the clause, in the margin: Maya asks, then Jo answers and the card grows to hold it. */
function Thread({ y }: { y: number }) {
  return (
    <g fontFamily={FONT}>
      <g className="hm-pop" style={at(T.thread)}>
        <rect
          className={CARD}
          x={MARGIN.x}
          y={y}
          width={MARGIN.w}
          height="40"
          rx="6"
          strokeWidth="0.8"
        />
        <rect
          className={`hm-fade ${CARD}`}
          style={at(T.reply)}
          x={MARGIN.x}
          y={y}
          width={MARGIN.w}
          height="78"
          rx="6"
          strokeWidth="0.8"
        />
        <Person y={y + 12} initials="MC" name="Maya Chen" when="10:42" colour={COMMENTER} />
        <text className={INK} x={MARGIN.x + 8} y={y + 33} fontSize="8">
          Could we make this sixty days?
        </text>
      </g>
      <g className="hm-fade" style={at(T.reply + 0.1)}>
        <path
          className={LINE}
          d={`M${MARGIN.x + 8} ${y + 40}h${MARGIN.w - 16}`}
          strokeWidth="0.7"
        />
        <Person y={y + 51} initials="JR" name="Jo Reyes" when="10:44" colour={TEAMMATE} />
        <text className={INK} x={MARGIN.x + 8} y={y + 71} fontSize="8">
          Done, it says sixty now.
        </text>
      </g>
    </g>
  );
}

/** The page bar over the pages' foot: the page in view and how many, then the zoom. */
function PageBar() {
  const x = RAIL + PANEL.w + (600 - RAIL - PANEL.w) / 2;
  return (
    <g fontFamily={FONT} fontSize="8" className={INK}>
      <rect
        className="fill-slate-100 stroke-slate-200 drop-shadow-[0_1px_2px_rgb(15_23_42/0.16)] dark:fill-slate-800 dark:stroke-slate-700"
        x={x - 74}
        y="345"
        width="148"
        height="20"
        rx="10"
        strokeWidth="0.8"
      />
      <Glyph
        icon={lucideChevronLeft}
        x={x - 62}
        y={355}
        size={9}
        className={`${ICON} opacity-40`}
      />
      <text x={x - 38} y="358" textAnchor="middle">
        1 / 3
      </text>
      <Glyph icon={lucideChevronRight} x={x - 15} y={355} size={9} />
      <path
        className="stroke-slate-300 dark:stroke-slate-600"
        d={`M${x - 4} 350v10`}
        strokeWidth="0.8"
      />
      <Glyph icon={lucideMinus} x={x + 9} y={355} size={9} />
      <text x={x + 32} y="358" textAnchor="middle">
        100%
      </text>
      <Glyph icon={lucideChevronDown} x={x + 48} y={355} size={7} />
      <Glyph icon={lucidePlus} x={x + 62} y={355} size={9} />
    </g>
  );
}

export function PdfBoard() {
  const noticeY = 152;
  // The clause's words before and after Jo's edit, each held to its width so the highlight ends where they do.
  const before = { clause: "thirty days' notice", w: 75 };
  const after = { clause: "sixty days' notice", w: 72 };
  const rest = 'in writing, counted from';
  const fieldY = 211;
  const signY = 300;
  const tenant = LEFT + 136;
  return (
    <>
      {/* The page, its soft shadow under it, printed whole. */}
      <g className="hm-fade" style={at(T.page)}>
        <rect
          x={PAGE.x + 1}
          y={PAGE.y + 2}
          width={PAGE.w}
          height={PAGE.h}
          fill="#0f172a"
          opacity="0.08"
        />
        <rect className={PAPER} x={PAGE.x} y={PAGE.y} width={PAGE.w} height={PAGE.h} />
        <Printed y={46} size={18} weight={700}>
          Rental agreement
        </Printed>
        <Printed y={59} size={8.5} className={PRINT_SOFT}>
          12 Canal Street, second floor
        </Printed>
        <Printed y={82} size={10.5} weight={700}>
          1. Term
        </Printed>
        <Printed y={95}>The tenancy starts on 1 March and runs for one year.</Printed>
        <Printed y={107}>After that it goes on from month to month.</Printed>
        <Printed y={127} size={10.5} weight={700}>
          2. Notice
        </Printed>
        <Printed y={140}>Either side may end this agreement by giving</Printed>
        <Printed y={noticeY + 12}>the first day of the next month.</Printed>
        <Printed y={186} size={10.5} weight={700}>
          3. Signed by both sides
        </Printed>
        <Printed y={199}>Each side keeps a copy of this agreement.</Printed>
      </g>

      {/* The clause: highlighted, then its words changed on the page by Jo, whose hold on the box shows meanwhile. */}
      <rect
        className={`hm-wipe ${HIGHLIGHT}`}
        style={at(T.highlight)}
        x={LEFT - 1}
        y={noticeY - 8.5}
        width="76"
        height="11.5"
      />
      <g className="hm-fade" style={at(T.page)}>
        <g className="hp-out" style={at(T.edit)}>
          <Printed y={noticeY} w={before.w}>
            {before.clause}
          </Printed>
          <Printed x={LEFT + before.w + 2.4} y={noticeY}>
            {rest}
          </Printed>
        </g>
      </g>
      <g className="hm-fade" style={at(T.edit + 0.1)}>
        <Printed y={noticeY} w={after.w}>
          {after.clause}
        </Printed>
        <Printed x={LEFT + after.w + 2.4} y={noticeY}>
          {rest}
        </Printed>
      </g>
      <g className="hp-hold" style={at(T.hold, { '--dur': '1.8s' })} fontFamily={FONT}>
        <rect
          x={LEFT - 3}
          y={130}
          width={COLUMN + 6}
          height="38"
          fill="none"
          stroke={TEAMMATE}
          strokeWidth="1"
        />
        <rect x={RIGHT - 9} y="121" width="12" height="9" rx="1.5" fill={TEAMMATE} />
        <text
          x={RIGHT - 3}
          y="127.8"
          textAnchor="middle"
          fontSize="6.4"
          fontWeight="700"
          fill="#fff"
        >
          Jo
        </text>
      </g>

      {/* The fields, filled in by you, then the box ticked. */}
      <g className="hm-fade" style={at(T.page)}>
        <Printed y={fieldY + 10}>Tenant</Printed>
        <Printed x={tenant - 5} y={fieldY + 10}>
          Moves in
        </Printed>
        <Field x={LEFT + 32} y={fieldY} w={92} text="Sam Okafor" d={T.name} />
        <Field x={tenant + 36} y={fieldY} w={60} text="1 March 2027" d={T.date} />
        <rect className={FIELD} x={LEFT} y={fieldY + 22} width="9" height="9" strokeWidth="0.5" />
        <path
          className={`hm-pop ${RULE}`}
          style={at(T.tick)}
          d={`M${LEFT + 2} ${fieldY + 26.6}l2 2.2 3.4-4.6`}
          fill="none"
          strokeWidth="1.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <Printed x={LEFT + 14} y={fieldY + 29.6}>
          I have read the house rules
        </Printed>
      </g>

      {/* Both signature lines: the landlord's signed when the file came, yours drawn as you watch. */}
      <g className="hm-fade" style={at(T.page)}>
        <path className={RULE} d={`M${LEFT} ${signY}h96M${tenant} ${signY}h96`} strokeWidth="0.6" />
        <Printed y={signY + 11} size={7.5} className={PRINT_SOFT}>
          Landlord
        </Printed>
        <Printed x={tenant} y={signY + 11} size={7.5} className={PRINT_SOFT}>
          Tenant
        </Printed>
        <path
          className="stroke-[#1e3a8a] dark:stroke-[#9db4f5]"
          d={`M${LEFT + 6} ${signY - 5}c5-17 11-21 11-13s-8 15-4 15 7-9 10-9-2 9 1 9 5-9 8-9-1 8 2 8 6-20 9-20-6 20-2 20 6-8 9-8-2 8 1 8 9-3 22-8`}
          fill="none"
          strokeWidth="1.1"
          strokeLinecap="round"
        />
      </g>
      <path
        className="hm-draw stroke-[#0f172a] dark:stroke-[#e8edf7]"
        style={at(T.sign, { '--len': 100, '--dur': '1.4s' })}
        pathLength={100}
        d={`M${tenant + 20} ${signY - 20}c-6-5-14-1-11 5s12 5 9 11-14 5-14 0c6-2 16-9 20-9s-4 9 0 9 5-9 8-9 0 9 3 9 4-9 7-9 0 9 3 9 5-24 10-22-8 24-5 24 5-10 9-9-2 9 2 9 8-4 14-10`}
        fill="none"
        strokeWidth="1.2"
        strokeLinecap="round"
      />

      <LeftSide />
      <Thread y={noticeY - 26} />
      <PageBar />
    </>
  );
}
