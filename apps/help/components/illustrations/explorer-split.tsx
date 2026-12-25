// The Explorer in Split, the design everyone gets (docs/specs/013-workspace/explorer-designs.md "Split"): the bar across
// the top, the menu, the one list with its path, and the chosen document large beside it. Labels are the real ones
// (sidebar-structure.ts, ContentsList.tsx, OriginSwitch.tsx, Preview.tsx, MostUsedLine.tsx).

import { Glyph, Star, Thumb, type GlyphKind } from './explorer-structure';
import { Button, Label, Scene } from './primitives';

const W = 560;
const H = 330;
const BAR = 34;
const MENU = 124;
const LIST = 206;

function MenuRow({
  y,
  label,
  glyph,
  current = false,
  level = 0,
  chevron,
}: {
  y: number;
  label: string;
  glyph: GlyphKind;
  current?: boolean;
  level?: number;
  chevron?: 'open' | 'closed';
}) {
  const cy = y + 9;
  const gx = 16 + level * 12;
  const cx = MENU - 14;
  return (
    <g>
      {current ? (
        <rect x={5} y={y} width={MENU - 10} height={18} rx={5} className="fill-brand-50" />
      ) : null}
      <g transform={`translate(${gx} ${cy}) scale(0.85)`}>
        <Glyph kind={glyph} active={current} />
      </g>
      <Label
        x={gx + 12}
        y={cy + 1}
        size={10}
        weight={current ? 600 : 500}
        tone={current ? 'accent' : 'body'}
      >
        {label}
      </Label>
      {chevron ? (
        <path
          d={
            chevron === 'open'
              ? `M${cx - 3} ${cy - 1.5} l3 3 l3 -3`
              : `M${cx - 1.5} ${cy - 3} l3 3 l-3 3`
          }
          className="fill-none stroke-slate-400"
          strokeWidth={1.3}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : null}
    </g>
  );
}

const rule = (d: string) => <path d={d} className="stroke-slate-200" strokeWidth={1.2} />;

/** The bar and the menu, around whatever stands beside them. */
function Frame({ current, children }: { current: 'home' | 'folder'; children: React.ReactNode }) {
  return (
    <Scene w={W} h={H} bg="none">
      <rect
        x={0.75}
        y={0.75}
        width={W - 1.5}
        height={H - 1.5}
        rx={10}
        className="fill-white stroke-slate-200"
        strokeWidth={1.5}
      />
      <path
        d={`M1.5 ${H - 11} V${BAR} H${MENU} V${H - 1.5} H11 A9.5 9.5 0 0 1 1.5 ${H - 11} Z`}
        className="fill-slate-50"
      />
      <path
        d={`M1.5 ${BAR} V11 A9.5 9.5 0 0 1 11 1.5 H${W - 11} A9.5 9.5 0 0 1 ${W - 1.5} 11 V${BAR} Z`}
        className="fill-slate-50"
      />
      {rule(`M1 ${BAR} H${W - 1}`)}
      {rule(`M${MENU} ${BAR} V${H - 1}`)}

      <Label x={14} y={18} size={12} weight={700} tone="strong">
        LiveDoc
      </Label>
      <rect
        x={186}
        y={7}
        width={166}
        height={20}
        rx={6}
        className="fill-white stroke-slate-300"
        strokeWidth={1.2}
      />
      <g className="fill-none stroke-slate-400" strokeWidth={1.3} strokeLinecap="round">
        <circle cx={197} cy={16} r={3.4} />
        <path d="M199.6 18.6 L202 21" />
      </g>
      <Label x={207} y={18} size={10} tone="muted">
        Search or filter documents
      </Label>
      <Button x={402} y={6} w={86} h={22} variant="primary" label="New Diagram" />
      <g className="fill-slate-400">
        <circle cx={504} cy={17} r={1.5} />
        <circle cx={509.5} cy={17} r={1.5} />
        <circle cx={515} cy={17} r={1.5} />
      </g>
      <circle cx={538} cy={17} r={8} className="fill-brand-600" />

      <MenuRow y={42} label="Home" glyph="home" current={current === 'home'} />
      <MenuRow y={61} label="Inbox" glyph="inbox" />
      <MenuRow y={80} label="Shared With Me" glyph="shared" />
      {rule(`M1 105 H${MENU}`)}
      <MenuRow y={112} label="Documents" glyph="folder" chevron="open" />
      <MenuRow y={131} label="Personal" glyph="folder" level={1} />
      <MenuRow
        y={150}
        label="Projects"
        glyph="folder"
        level={1}
        chevron="closed"
        current={current === 'folder'}
      />
      <MenuRow y={169} label="Design" glyph="team" chevron="closed" />
      {rule(`M1 ${H - 50} H${MENU}`)}
      <MenuRow y={H - 44} label="Library" glyph="library" />
      <MenuRow y={H - 25} label="Trash" glyph="trash" />
      {children}
    </Scene>
  );
}

type Row = { name: string; when: string; thumb: number; under?: string; star?: boolean };

/** The switch over a list: whose documents it holds. */
function Origins({ x, y, counts }: { x: number; y: number; counts: readonly number[] }) {
  const at = [0, 38, 90, 154];
  return (
    <g>
      <rect x={x - 6} y={y - 9} width={36} height={18} rx={5} className="fill-brand-50" />
      {['All', 'By You', 'Generated', 'Others'].map((label, i) => (
        <g key={label}>
          <Label
            x={x + at[i]!}
            y={y + 1}
            size={10}
            weight={i === 0 ? 600 : 500}
            tone={i === 0 ? 'accent' : 'body'}
          >
            {label}
          </Label>
          <Label x={x + at[i]! + [17, 34, 53, 34][i]!} y={y + 1} size={10} tone="muted">
            {counts[i]}
          </Label>
        </g>
      ))}
    </g>
  );
}

function Rows({
  x,
  y,
  rows,
  stride,
}: {
  x: number;
  y: number;
  rows: readonly Row[];
  stride: number;
}) {
  return rows.map((row, i) => {
    const top = y + i * stride;
    const cy = top + stride / 2;
    const tall = row.under !== undefined;
    return (
      <g key={row.name}>
        {i === 0 ? (
          <rect x={x} y={top} width={LIST - 12} height={stride} rx={5} className="fill-brand-50" />
        ) : null}
        <rect
          x={x + 6}
          y={cy - 8}
          width={26}
          height={16}
          rx={3}
          className="fill-white stroke-slate-200"
          strokeWidth={1}
        />
        <g transform={`translate(${x + 6} ${cy - 8}) scale(0.42)`}>
          <Thumb x={0} y={0} w={62} h={38} kind={row.thumb} />
        </g>
        <Label
          x={x + 40}
          y={tall ? cy - 5 : cy + 1}
          size={10}
          weight={500}
          tone={i === 0 ? 'accent' : 'strong'}
        >
          {row.name}
        </Label>
        {row.star ? <Star x={x + 46 + row.name.length * 5.1} y={tall ? cy - 6 : cy} /> : null}
        {tall ? (
          <Label x={x + 40} y={cy + 8} size={10} tone="muted">
            {row.under}
          </Label>
        ) : null}
        <Label x={x + LIST - 20} y={cy + 1} size={10} tone="muted" anchor="end">
          {row.when}
        </Label>
      </g>
    );
  });
}

/** The chosen document: its picture, its name with Share and Open, and what is known of it. */
function Preview({
  y,
  name,
  facts,
}: {
  y: number;
  name: string;
  facts: readonly [string, string][];
}) {
  const x = MENU + LIST + 14;
  const w = W - x - 14;
  const h = 88;
  return (
    <g>
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx={6}
        className="fill-white stroke-slate-200"
        strokeWidth={1.2}
      />
      <g transform={`translate(${x + 22} ${y + 6}) scale(1.5)`}>
        <Thumb x={0} y={0} w={(w - 44) / 1.5} h={(h - 12) / 1.5} kind={1} />
      </g>
      <Label x={x} y={y + h + 18} size={12} weight={700} tone="strong">
        {name}
      </Label>
      <Button x={x + w - 92} y={y + h + 8} w={44} h={20} label="Share" />
      <Button x={x + w - 42} y={y + h + 8} w={42} h={20} variant="primary" label="Open" />
      {facts.map(([what, value], i) => (
        <g key={what}>
          <Label x={x} y={y + h + 44 + i * 17} size={10} tone="muted">
            {what}
          </Label>
          <Label x={x + 50} y={y + h + 44 + i * 17} size={10} tone="strong">
            {value}
          </Label>
        </g>
      ))}
    </g>
  );
}

/** A folder open in the list, under its path, with its first document shown beside it. */
export function ExplorerSplitLayout() {
  const x = MENU + 6;
  return (
    <Frame current="folder">
      {rule(`M${MENU + LIST} ${BAR} V${H - 1}`)}
      <Label x={x + 6} y={52} size={11} tone="muted">
        Documents
      </Label>
      <path
        d={`M${x + 66} 48.5 l3 3 l-3 3`}
        className="fill-none stroke-slate-400"
        strokeWidth={1.3}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Label x={x + 76} y={52} size={11} weight={700} tone="strong">
        Projects
      </Label>
      <Origins x={x + 8} y={74} counts={[6, 4, 2, 0]} />
      <g transform={`translate(${x + 19} 101)`}>
        <Glyph kind="folder" />
      </g>
      <Label x={x + 40} y={102} size={10} weight={500} tone="strong">
        Autumn launch
      </Label>
      <Label x={x + 112} y={102} size={10} tone="muted">
        4
      </Label>
      <Label x={x + LIST - 20} y={102} size={10} tone="muted" anchor="end">
        Tue
      </Label>
      <Rows
        x={x}
        y={114}
        stride={26}
        rows={[
          { name: 'Payments', when: '11:16', thumb: 1 },
          { name: 'Roadmap', when: 'Yesterday', thumb: 2, star: true },
          { name: 'Onboarding', when: 'Mon', thumb: 0 },
          { name: 'Pricing options', when: '12 Dec', thumb: 2 },
          { name: 'Release checklist', when: '1 Dec', thumb: 0 },
          { name: 'Retro, sprint 31', when: '24 Nov', thumb: 1 },
        ]}
      />
      <Preview
        y={48}
        name="Payments"
        facts={[
          ['Where', 'Projects'],
          ['Changed', '11:16, by you'],
          ['Made', '22 Oct'],
          ['Holds', '44 elements, 2 comments'],
        ]}
      />
    </Frame>
  );
}

const USED = ['Roadmap', 'Planner', 'Payments', 'Runbook', 'Onboarding'];

/** Home: the most used on one line of pictures, over what was touched last and the document shown. */
export function ExplorerSplitHome() {
  const x = MENU + 6;
  const line = 104;
  const tile = 72;
  return (
    <Frame current="home">
      <Label x={x + 6} y={46} size={10} tone="muted">
        Most Used
      </Label>
      {USED.map((name, i) => {
        const left = x + 6 + i * (tile + 10);
        return (
          <g key={name}>
            <rect
              x={left}
              y={53}
              width={tile}
              height={32}
              rx={4}
              className="fill-white stroke-slate-200"
              strokeWidth={1.1}
            />
            <g transform={`translate(${left + 8} 54) scale(0.8)`}>
              <Thumb x={0} y={0} w={70} h={38} kind={(i + 2) % 3} />
            </g>
            <Label x={left} y={94} size={10} tone="strong">
              {name}
            </Label>
          </g>
        );
      })}
      {rule(`M${MENU} ${line} H${W - 1}`)}
      {rule(`M${MENU + LIST} ${line} V${H - 1}`)}
      <Label x={x + 6} y={line + 15} size={11} weight={700} tone="strong">
        Recent
      </Label>
      <Origins x={x + 8} y={line + 35} counts={[48, 31, 12, 5]} />
      <Label x={x + 6} y={line + 57} size={10} tone="muted">
        Today
      </Label>
      <Rows
        x={x}
        y={line + 66}
        stride={34}
        rows={[
          { name: 'Payments', when: '16:33', thumb: 1, under: 'Priya commented' },
          { name: 'Checkout', when: '15:20', thumb: 2, under: 'Projects', star: true },
          { name: 'Agent plan', when: '12:42', thumb: 0, under: 'Projects' },
          { name: 'Planner', when: '09:05', thumb: 1, under: 'Personal' },
        ]}
      />
      <Preview
        y={line + 12}
        name="Payments"
        facts={[
          ['Where', 'Projects'],
          ['Changed', 'Priya commented, 16:33'],
          ['Made', '22 Oct'],
          ['Holds', '44 elements, 2 comments'],
        ]}
      />
    </Frame>
  );
}
